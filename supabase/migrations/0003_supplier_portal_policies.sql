-- Verdant: Supplier Portal & Submission Review Workflow Policies (Additive Migration)
-- Safe to run after 0001_initial_schema.sql and 0002_security_hardening.sql without editing them.

-- 1. Storage bucket & RLS policies for supporting evidence documents
insert into storage.buckets (id, name, public)
values ('submission-documents', 'submission-documents', false)
on conflict (id) do nothing;

drop policy if exists "Org enterprise and owning suppliers can read submission documents" on storage.objects;
create policy "Org enterprise and owning suppliers can read submission documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'submission-documents'
    and (
      (
        public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
        and (storage.foldername(name))[1] = public.current_user_org_id()::text
      )
      or (
        public.current_user_role() = 'supplier'
        and (storage.foldername(name))[2] = public.current_user_supplier_id()::text
      )
    )
  );

drop policy if exists "Suppliers and admins can upload submission documents" on storage.objects;
create policy "Suppliers and admins can upload submission documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'submission-documents'
    and (
      (
        public.current_user_role() = 'enterprise_admin'
        and (storage.foldername(name))[1] = public.current_user_org_id()::text
      )
      or (
        public.current_user_role() = 'supplier'
        and (storage.foldername(name))[2] = public.current_user_supplier_id()::text
      )
    )
  );

drop policy if exists "Suppliers and admins can delete submission documents" on storage.objects;
create policy "Suppliers and admins can delete submission documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'submission-documents'
    and (
      (
        public.current_user_role() = 'enterprise_admin'
        and (storage.foldername(name))[1] = public.current_user_org_id()::text
      )
      or (
        public.current_user_role() = 'supplier'
        and (storage.foldername(name))[2] = public.current_user_supplier_id()::text
      )
    )
  );

-- 2. Allow suppliers & enterprise reviewers to sync request_suppliers.status
drop policy if exists "Suppliers can update own request_suppliers status" on public.request_suppliers;
create policy "Suppliers can update own request_suppliers status"
  on public.request_suppliers for update
  using (
    supplier_id = public.current_user_supplier_id()
    and public.current_user_role() = 'supplier'
  )
  with check (
    supplier_id = public.current_user_supplier_id()
    and public.current_user_role() = 'supplier'
    and status in ('in_progress', 'submitted')
  );

drop policy if exists "Enterprise reviewers can update org request_suppliers status" on public.request_suppliers;
create policy "Enterprise reviewers can update org request_suppliers status"
  on public.request_suppliers for update
  using (
    public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
    and exists (
      select 1 from public.data_requests dr
      where dr.id = request_suppliers.request_id
        and dr.organization_id = public.current_user_org_id()
    )
  )
  with check (
    public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
    and exists (
      select 1 from public.data_requests dr
      where dr.id = request_suppliers.request_id
        and dr.organization_id = public.current_user_org_id()
    )
  );

-- 3. Allow suppliers and enterprise reviewers to manage document_extractions
drop policy if exists "Suppliers and enterprise users can manage document_extractions" on public.document_extractions;
create policy "Suppliers and enterprise users can manage document_extractions"
  on public.document_extractions for all
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_extractions.document_id
        and (
          (d.supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
          or (d.organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
        )
    )
  )
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_extractions.document_id
        and (
          (d.supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
          or (d.organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
        )
    )
  );

-- 4. Cross-role notification helper for submission / review events
create or replace function public.notify_submission_participants(
  p_submission_id uuid,
  p_title text,
  p_message text,
  p_type text,
  p_link text,
  p_target_audience text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  sub_rec public.submissions%rowtype;
  caller_role public.user_role;
  caller_org uuid;
  caller_sup uuid;
begin
  select * into sub_rec from public.submissions where id = p_submission_id;
  if not found then
    return;
  end if;

  caller_role := public.current_user_role();
  caller_org := public.current_user_org_id();
  caller_sup := public.current_user_supplier_id();

  if caller_role = 'supplier' and sub_rec.supplier_id <> caller_sup then
    return;
  end if;
  if caller_role in ('enterprise_admin', 'enterprise_reviewer') and sub_rec.organization_id <> caller_org then
    return;
  end if;

  if p_target_audience = 'enterprise' then
    insert into public.notifications (organization_id, user_id, title, message, type, link)
    select sub_rec.organization_id, p.id, p_title, p_message, p_type, p_link
    from public.profiles p
    where p.organization_id = sub_rec.organization_id
      and p.role in ('enterprise_admin', 'enterprise_reviewer');
  elsif p_target_audience = 'supplier' then
    insert into public.notifications (organization_id, user_id, title, message, type, link)
    select sub_rec.organization_id, p.id, p_title, p_message, p_type, p_link
    from public.profiles p
    where p.supplier_id = sub_rec.supplier_id
      and p.role = 'supplier';
  end if;
end;
$$;
