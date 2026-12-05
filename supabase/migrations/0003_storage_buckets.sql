-- Verdant: Supabase Storage Buckets & RLS Policies (Optional Enhancement)
-- Creates buckets for organization logos, user avatars, and supplier evidence documents.

insert into storage.buckets (id, name, public)
values
  ('organization-logos', 'organization-logos', true),
  ('avatars', 'avatars', true),
  ('documents', 'documents', false)
on conflict (id) do nothing;

-- Organization Logos: public read, enterprise_admin write inside their own org folder
drop policy if exists "Public can view organization logos" on storage.objects;
create policy "Public can view organization logos"
  on storage.objects for select
  using (bucket_id = 'organization-logos');

drop policy if exists "Enterprise admins can manage own org logos" on storage.objects;
create policy "Enterprise admins can manage own org logos"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'organization-logos'
    and public.current_user_role() = 'enterprise_admin'
    and (storage.foldername(name))[1] = public.current_user_org_id()::text
  )
  with check (
    bucket_id = 'organization-logos'
    and public.current_user_role() = 'enterprise_admin'
    and (storage.foldername(name))[1] = public.current_user_org_id()::text
  );

-- Avatars: public read, users manage files inside their own userId folder
drop policy if exists "Public can view avatars" on storage.objects;
create policy "Public can view avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users can manage own avatars" on storage.objects;
create policy "Users can manage own avatars"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Supplier Evidence Documents: private bucket scoped to org enterprise users or owning supplier
drop policy if exists "Org enterprise users and owning suppliers can read documents" on storage.objects;
create policy "Org enterprise users and owning suppliers can read documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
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

drop policy if exists "Enterprise admins and owning suppliers can upload documents" on storage.objects;
create policy "Enterprise admins and owning suppliers can upload documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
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
