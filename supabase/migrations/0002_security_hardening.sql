-- Verdant: Security Hardening Migration (Phase 6)
-- Prevents non-admin users from escalating their own role, organization_id,
-- or supplier_id on public.profiles, and tightens cross-organization WITH CHECK clauses.

create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role public.user_role;
begin
  -- Allow service-role / SQL editor / trigger operations with no auth.uid()
  if auth.uid() is null then
    return new;
  end if;

  caller_role := public.current_user_role();

  if caller_role <> 'enterprise_admin' then
    if new.role is distinct from old.role then
      raise exception 'Permission denied: cannot modify profile role';
    end if;
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Permission denied: cannot modify organization_id';
    end if;
    if new.supplier_id is distinct from old.supplier_id then
      raise exception 'Permission denied: cannot modify supplier_id';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_privilege_escalation on public.profiles;
create trigger trg_prevent_profile_privilege_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Tighten admin profile management policy so admins cannot move users into another organization
drop policy if exists "Admins can manage profiles in their org" on public.profiles;
create policy "Admins can manage profiles in their org"
  on public.profiles for update
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  )
  with check (
    (organization_id = public.current_user_org_id() or organization_id is null)
    and public.current_user_role() = 'enterprise_admin'
  );

-- Tighten submission update WITH CHECK for enterprise users
drop policy if exists "Enterprise admins and reviewers can update submissions" on public.submissions;
create policy "Enterprise admins and reviewers can update submissions"
  on public.submissions for update
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
  )
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
  );
