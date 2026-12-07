-- Verdant: Supplier Invitation & Auto-Link Matching Enhancement
-- Ensures invited suppliers (or suppliers matched by contact_email when signing up via supplier invite)
-- are always linked to their suppliers record with role = 'supplier'.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite_record public.team_invitations%rowtype;
  supplier_record public.suppliers%rowtype;
  new_org_id uuid;
  full_name_val text;
  org_name_val text;
begin
  full_name_val := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));
  org_name_val := nullif(trim(coalesce(new.raw_user_meta_data ->> 'organization_name', '')), '');

  -- 1. Check if a pending invitation exists for this email
  select * into invite_record
  from public.team_invitations
  where lower(email) = lower(new.email)
    and status = 'pending'
  order by created_at desc
  limit 1;

  if found then
    insert into public.profiles (id, organization_id, supplier_id, full_name, email, role)
    values (new.id, invite_record.organization_id, invite_record.supplier_id, full_name_val, new.email, invite_record.role);

    update public.team_invitations
      set status = 'accepted', accepted_at = now()
      where id = invite_record.id;

    if invite_record.role = 'supplier' and invite_record.supplier_id is not null then
      update public.suppliers
        set status = 'active'
        where id = invite_record.supplier_id and status = 'invited';
    end if;

    return new;
  end if;

  -- 2. Fallback: if signing up without an organization_name (e.g. supplier portal activation)
  --    and a matching supplier contact_email exists, link as supplier.
  if org_name_val is null then
    select * into supplier_record
    from public.suppliers
    where lower(contact_email) = lower(new.email)
    order by created_at desc
    limit 1;

    if found then
      insert into public.profiles (id, organization_id, supplier_id, full_name, email, role)
      values (new.id, supplier_record.organization_id, supplier_record.id, full_name_val, new.email, 'supplier');

      update public.suppliers
        set status = 'active'
        where id = supplier_record.id and status = 'invited';

      return new;
    end if;
  end if;

  -- 3. Otherwise create a new enterprise organization and admin profile
  insert into public.organizations (name, onboarding_completed, onboarding_step)
  values (coalesce(org_name_val, full_name_val || '''s Organization'), false, 1)
  returning id into new_org_id;

  insert into public.profiles (id, organization_id, full_name, email, role)
  values (new.id, new_org_id, full_name_val, new.email, 'enterprise_admin');

  return new;
end;
$$;
