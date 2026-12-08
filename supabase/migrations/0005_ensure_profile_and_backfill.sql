-- Verdant: Profile Backfill & Self-Healing ensure_my_profile() RPC
-- Fixes existing auth.users rows that lack a public.profiles / organization_id record
-- and guarantees authenticated sessions always resolve a real database profile.

create or replace function public.provision_profile_for_user(
  p_user_id uuid,
  p_email text,
  p_meta jsonb default '{}'::jsonb
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_prof public.profiles%rowtype;
  invite_record public.team_invitations%rowtype;
  supplier_record public.suppliers%rowtype;
  new_org_id uuid;
  full_name_val text;
  org_name_val text;
  result_prof public.profiles%rowtype;
begin
  full_name_val := coalesce(
    nullif(trim(coalesce(p_meta ->> 'full_name', '')), ''),
    split_part(coalesce(p_email, 'user'), '@', 1)
  );
  org_name_val := nullif(trim(coalesce(p_meta ->> 'organization_name', '')), '');

  select * into existing_prof from public.profiles where id = p_user_id;
  if found then
    if existing_prof.role = 'enterprise_admin' and existing_prof.organization_id is null then
      insert into public.organizations (name, onboarding_completed, onboarding_step)
      values (coalesce(org_name_val, full_name_val || '''s Organization'), false, 1)
      returning id into new_org_id;

      update public.profiles
        set organization_id = new_org_id
        where id = p_user_id
        returning * into result_prof;
      return result_prof;
    end if;
    return existing_prof;
  end if;

  -- 1. Check pending team/supplier invitation
  select * into invite_record
  from public.team_invitations
  where lower(email) = lower(p_email)
    and status = 'pending'
  order by created_at desc
  limit 1;

  if found then
    insert into public.profiles (id, organization_id, supplier_id, full_name, email, role)
    values (p_user_id, invite_record.organization_id, invite_record.supplier_id, full_name_val, p_email, invite_record.role)
    returning * into result_prof;

    update public.team_invitations
      set status = 'accepted', accepted_at = now()
      where id = invite_record.id;

    if invite_record.role = 'supplier' and invite_record.supplier_id is not null then
      update public.suppliers
        set status = 'active'
        where id = invite_record.supplier_id and status = 'invited';
    end if;

    return result_prof;
  end if;

  -- 2. Check supplier contact_email fallback when signing up without an organization_name
  if org_name_val is null then
    select * into supplier_record
    from public.suppliers
    where lower(contact_email) = lower(p_email)
    order by created_at desc
    limit 1;

    if found then
      insert into public.profiles (id, organization_id, supplier_id, full_name, email, role)
      values (p_user_id, supplier_record.organization_id, supplier_record.id, full_name_val, p_email, 'supplier')
      returning * into result_prof;

      update public.suppliers
        set status = 'active'
        where id = supplier_record.id and status = 'invited';

      return result_prof;
    end if;
  end if;

  -- 3. Provision a fresh Enterprise Organization & Admin profile
  insert into public.organizations (name, onboarding_completed, onboarding_step)
  values (coalesce(org_name_val, full_name_val || '''s Organization'), false, 1)
  returning id into new_org_id;

  insert into public.profiles (id, organization_id, full_name, email, role)
  values (p_user_id, new_org_id, full_name_val, p_email, 'enterprise_admin')
  returning * into result_prof;

  return result_prof;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.provision_profile_for_user(new.id, new.email, new.raw_user_meta_data);
  return new;
end;
$$;

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
  u_email text;
  u_meta jsonb;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select email, raw_user_meta_data into u_email, u_meta
  from auth.users
  where id = uid;

  return public.provision_profile_for_user(uid, u_email, u_meta);
end;
$$;

grant execute on function public.ensure_my_profile() to authenticated;

-- Backfill any existing auth.users that do not yet have a complete profile
do $$
declare
  u record;
begin
  for u in select id, email, raw_user_meta_data from auth.users loop
    perform public.provision_profile_for_user(u.id, u.email, u.raw_user_meta_data);
  end loop;
end $$;
