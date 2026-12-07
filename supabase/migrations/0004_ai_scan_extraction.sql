-- Verdant: AI Document Scan & Extraction Schema Extensions (Additive Migration)
-- Run in Supabase SQL Editor after 0001_initial_schema.sql, 0002_security_hardening.sql, and 0003_supplier_portal_policies.sql.

-- 1. submission_values: provenance & extraction confirmation fields
alter table public.submission_values
  add column if not exists extracted_value numeric(18, 4),
  add column if not exists extracted_unit text,
  add column if not exists entry_method text not null default 'manual' check (entry_method in ('manual', 'extracted')),
  add column if not exists confidence numeric(5, 4),
  add column if not exists confirmed_by_supplier boolean not null default false;

-- Allow 'unverified' alongside existing ('pending', 'verified', 'flagged')
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.submission_values'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%verification_status%';
  if c_name is not null then
    execute format('alter table public.submission_values drop constraint %I', c_name);
  end if;
end $$;

alter table public.submission_values
  add constraint submission_values_verification_status_check
  check (verification_status in ('pending', 'unverified', 'verified', 'flagged'));

-- 2. documents: metric linkage & soft-archiving on replacement (is_current = false)
alter table public.documents
  add column if not exists metric_id uuid references public.metrics(id) on delete set null,
  add column if not exists is_current boolean not null default true;

create index if not exists idx_documents_submission_current
  on public.documents (submission_id, is_current);

-- 3. document_extractions: audit payload, errors & completion timestamp
alter table public.document_extractions
  add column if not exists raw_response jsonb,
  add column if not exists error_message text,
  add column if not exists completed_at timestamptz;

-- 4. Update private storage policies on 'submission-documents' to allow supplier path:
--    {supplier_id}/{submission_id}/{metric_key or 'general'}/{timestamp}-{safe-filename}
--    while remaining backwards-compatible with {organization_id}/{supplier_id}/...
drop policy if exists "Org enterprise and owning suppliers can read submission documents" on storage.objects;
create policy "Org enterprise and owning suppliers can read submission documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'submission-documents'
    and (
      (
        public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
        and (
          (storage.foldername(name))[1] = public.current_user_org_id()::text
          or exists (
            select 1 from public.documents d
            where d.storage_path = name
              and d.organization_id = public.current_user_org_id()
          )
        )
      )
      or (
        public.current_user_role() = 'supplier'
        and (
          (storage.foldername(name))[1] = public.current_user_supplier_id()::text
          or (storage.foldername(name))[2] = public.current_user_supplier_id()::text
        )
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
        and (
          (storage.foldername(name))[1] = public.current_user_supplier_id()::text
          or (storage.foldername(name))[2] = public.current_user_supplier_id()::text
        )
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
        and (
          (storage.foldername(name))[1] = public.current_user_supplier_id()::text
          or (storage.foldername(name))[2] = public.current_user_supplier_id()::text
        )
      )
    )
  );
