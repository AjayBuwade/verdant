-- Verdant: Break Circular RLS Recursion Between data_requests and request_suppliers
-- Uses SECURITY DEFINER helper functions so data_requests, request_metrics, and request_suppliers
-- never recurse into each other's RLS policies.

create or replace function public.is_supplier_assigned_to_request(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.request_suppliers rs
    where rs.request_id = p_request_id
      and rs.supplier_id = public.current_user_supplier_id()
  );
$$;

create or replace function public.request_belongs_to_current_org(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.data_requests dr
    where dr.id = p_request_id
      and dr.organization_id = public.current_user_org_id()
  );
$$;

grant execute on function public.is_supplier_assigned_to_request(uuid) to authenticated, service_role;
grant execute on function public.request_belongs_to_current_org(uuid) to authenticated, service_role;

-- 1. data_requests
drop policy if exists "Enterprise users view org requests; suppliers view assigned requests" on public.data_requests;
create policy "Enterprise users view org requests; suppliers view assigned requests"
  on public.data_requests for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
    or (
      public.current_user_role() = 'supplier'
      and public.is_supplier_assigned_to_request(id)
    )
  );

-- 2. request_metrics
drop policy if exists "Users with request access can view request_metrics" on public.request_metrics;
create policy "Users with request access can view request_metrics"
  on public.request_metrics for select
  using (
    (
      public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
      and public.request_belongs_to_current_org(request_id)
    )
    or (
      public.current_user_role() = 'supplier'
      and public.is_supplier_assigned_to_request(request_id)
    )
  );

drop policy if exists "Admins can manage request_metrics" on public.request_metrics;
create policy "Admins can manage request_metrics"
  on public.request_metrics for all
  using (
    public.current_user_role() = 'enterprise_admin'
    and public.request_belongs_to_current_org(request_id)
  )
  with check (
    public.current_user_role() = 'enterprise_admin'
    and public.request_belongs_to_current_org(request_id)
  );

-- 3. request_suppliers
drop policy if exists "Enterprise users view org request_suppliers; suppliers view own" on public.request_suppliers;
create policy "Enterprise users view org request_suppliers; suppliers view own"
  on public.request_suppliers for select
  using (
    (
      public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
      and public.request_belongs_to_current_org(request_id)
    )
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

drop policy if exists "Admins can manage request_suppliers" on public.request_suppliers;
create policy "Admins can manage request_suppliers"
  on public.request_suppliers for all
  using (
    public.current_user_role() = 'enterprise_admin'
    and public.request_belongs_to_current_org(request_id)
  )
  with check (
    public.current_user_role() = 'enterprise_admin'
    and public.request_belongs_to_current_org(request_id)
  );

drop policy if exists "Enterprise reviewers can update org request_suppliers status" on public.request_suppliers;
create policy "Enterprise reviewers can update org request_suppliers status"
  on public.request_suppliers for update
  using (
    public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
    and public.request_belongs_to_current_org(request_id)
  )
  with check (
    public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
    and public.request_belongs_to_current_org(request_id)
  );
