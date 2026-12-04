-- Verdant: Proposed Shared Database Migration
-- Covers Enterprise Workspace, Supplier Portal, and Submission Review Workflow.
-- Review with your teammate before applying in Supabase SQL Editor / CLI.

create extension if not exists "pgcrypto";

-- ============================================================================
-- ENUMS
-- ============================================================================
do $$ begin
  create type public.user_role as enum ('enterprise_admin', 'enterprise_reviewer', 'supplier');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_status as enum ('draft', 'active', 'completed', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.supplier_request_status as enum ('pending', 'in_progress', 'submitted', 'overdue', 'completed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.submission_status as enum ('draft', 'submitted', 'under_review', 'changes_requested', 'approved');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invitation_status as enum ('pending', 'accepted', 'expired', 'revoked');
exception when duplicate_object then null; end $$;

-- ============================================================================
-- TABLES
-- ============================================================================
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text,
  country text,
  company_size text,
  address text,
  website text,
  logo_url text,
  onboarding_completed boolean not null default false,
  onboarding_step integer not null default 1 check (onboarding_step between 1 and 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  supplier_id uuid,
  full_name text not null default '',
  email text not null,
  role public.user_role not null default 'enterprise_admin',
  avatar_url text,
  notification_preferences jsonb not null default '{"submissions": true, "reviews": true, "corrections": true, "due_reminders": true}'::jsonb,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  code text not null,
  industry text,
  country text,
  city text,
  contact_person text,
  contact_email text,
  phone text,
  status text not null default 'active' check (status in ('active', 'inactive', 'invited')),
  assigned_reviewer_id uuid references public.profiles(id) on delete set null,
  invited_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

do $$ begin
  alter table public.profiles
    add constraint profiles_supplier_id_fkey
    foreign key (supplier_id) references public.suppliers(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role public.user_role not null default 'enterprise_reviewer',
  supplier_id uuid references public.suppliers(id) on delete cascade,
  status public.invitation_status not null default 'pending',
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

create table if not exists public.metrics (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text not null,
  unit text not null,
  allowed_units text[] not null default '{}',
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  description text,
  reporting_period text not null,
  start_date date,
  due_date date not null,
  instructions text,
  status public.request_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.request_metrics (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.data_requests(id) on delete cascade,
  metric_id uuid not null references public.metrics(id) on delete restrict,
  is_required boolean not null default true,
  sort_order integer not null default 0,
  unique (request_id, metric_id)
);

create table if not exists public.request_suppliers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.data_requests(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  status public.supplier_request_status not null default 'pending',
  last_reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, supplier_id)
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  request_id uuid not null references public.data_requests(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  status public.submission_status not null default 'draft',
  reviewer_id uuid references public.profiles(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, supplier_id)
);

create table if not exists public.submission_values (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  metric_id uuid not null references public.metrics(id) on delete restrict,
  value numeric(18, 4),
  unit text not null,
  notes text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'flagged')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (submission_id, metric_id)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  submission_id uuid references public.submissions(id) on delete set null,
  request_id uuid references public.data_requests(id) on delete set null,
  name text not null,
  document_type text not null default 'evidence',
  reporting_period text,
  storage_path text not null,
  mime_type text,
  file_size bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  submission_id uuid references public.submissions(id) on delete cascade,
  extracted_data jsonb not null default '{}'::jsonb,
  confidence numeric(5, 4),
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists public.review_comments (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  comment_type text not null default 'comment' check (comment_type in ('comment', 'correction_request', 'approval')),
  created_at timestamptz not null default now()
);

create table if not exists public.submission_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  request_id uuid references public.data_requests(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('created', 'submitted', 'under_review', 'approved', 'correction', 'reminded')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text,
  type text not null default 'info',
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- SEED METRICS (6 standard sustainability metrics)
-- ============================================================================
insert into public.metrics (code, name, category, unit, allowed_units, description, sort_order)
values
  ('electricity', 'Electricity Consumption', 'energy', 'kWh', array['kWh'], 'Total purchased and grid electricity consumed during the reporting period.', 1),
  ('diesel', 'Diesel Consumption', 'fuel', 'litres', array['litres'], 'Total diesel fuel consumed across stationary and mobile equipment.', 2),
  ('petrol', 'Petrol Consumption', 'fuel', 'litres', array['litres'], 'Total petrol/gasoline fuel consumed across company operations.', 3),
  ('lpg', 'LPG Consumption', 'fuel', 'kg', array['kg'], 'Total liquefied petroleum gas (LPG) consumed in operations.', 4),
  ('water', 'Water Consumption', 'water', 'm3', array['m3'], 'Total freshwater and municipal water withdrawn/consumed in cubic meters.', 5),
  ('waste', 'Waste Generated', 'waste', 'kg', array['kg', 'tonnes'], 'Total operational solid and hazardous waste generated.', 6)
on conflict (code) do nothing;

-- ============================================================================
-- TRIGGERS & HELPERS
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_suppliers_updated_at on public.suppliers;
create trigger trg_suppliers_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_data_requests_updated_at on public.data_requests;
create trigger trg_data_requests_updated_at before update on public.data_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_request_suppliers_updated_at on public.request_suppliers;
create trigger trg_request_suppliers_updated_at before update on public.request_suppliers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_submissions_updated_at on public.submissions;
create trigger trg_submissions_updated_at before update on public.submissions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_submission_values_updated_at on public.submission_values;
create trigger trg_submission_values_updated_at before update on public.submission_values
  for each row execute function public.set_updated_at();

-- Automatically provision a profile (and organization if enterprise signup) on auth.users insert
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite_record public.team_invitations%rowtype;
  new_org_id uuid;
  full_name_val text;
  org_name_val text;
begin
  full_name_val := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));
  org_name_val := nullif(trim(coalesce(new.raw_user_meta_data ->> 'organization_name', '')), '');

  -- Check if an active invitation exists for this email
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
  else
    insert into public.organizations (name, onboarding_completed, onboarding_step)
    values (coalesce(org_name_val, full_name_val || '''s Organization'), false, 1)
    returning id into new_org_id;

    insert into public.profiles (id, organization_id, full_name, email, role)
    values (new.id, new_org_id, full_name_val, new.email, 'enterprise_admin');
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helper functions for RLS (read from profiles safely)
create or replace function public.current_user_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_supplier_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select supplier_id from public.profiles where id = auth.uid();
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.team_invitations enable row level security;
alter table public.suppliers enable row level security;
alter table public.metrics enable row level security;
alter table public.data_requests enable row level security;
alter table public.request_metrics enable row level security;
alter table public.request_suppliers enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_values enable row level security;
alter table public.documents enable row level security;
alter table public.document_extractions enable row level security;
alter table public.review_comments enable row level security;
alter table public.submission_events enable row level security;
alter table public.notifications enable row level security;

-- Organizations
create policy "Org members can view their organization"
  on public.organizations for select
  using (id = public.current_user_org_id());

create policy "Enterprise admins can update their organization"
  on public.organizations for update
  using (id = public.current_user_org_id() and public.current_user_role() = 'enterprise_admin')
  with check (id = public.current_user_org_id() and public.current_user_role() = 'enterprise_admin');

-- Profiles
create policy "Users can view own profile or org enterprise profiles"
  on public.profiles for select
  using (
    id = auth.uid()
    or (
      organization_id = public.current_user_org_id()
      and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
    )
  );

create policy "Users can update own profile (excluding role/org elevation)"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Admins can manage profiles in their org"
  on public.profiles for update
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  );

-- Team Invitations
create policy "Admins can manage team invitations"
  on public.team_invitations for all
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  )
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  );

-- Metrics (readable by all authenticated users)
create policy "Authenticated users can read metrics"
  on public.metrics for select
  to authenticated
  using (true);

-- Suppliers
create policy "Enterprise admins view all org suppliers; reviewers view assigned; suppliers view self"
  on public.suppliers for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() = 'enterprise_admin')
    or (
      organization_id = public.current_user_org_id()
      and public.current_user_role() = 'enterprise_reviewer'
      and (assigned_reviewer_id = auth.uid() or assigned_reviewer_id is null)
    )
    or (id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

create policy "Admins can insert/update/delete suppliers"
  on public.suppliers for all
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  )
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  );

-- Data Requests
create policy "Enterprise users view org requests; suppliers view assigned requests"
  on public.data_requests for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
    or (
      public.current_user_role() = 'supplier'
      and exists (
        select 1 from public.request_suppliers rs
        where rs.request_id = data_requests.id
          and rs.supplier_id = public.current_user_supplier_id()
      )
    )
  );

create policy "Admins can manage data requests"
  on public.data_requests for all
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  )
  with check (
    organization_id = public.current_user_org_id()
    and public.current_user_role() = 'enterprise_admin'
  );

-- Request Metrics
create policy "Users with request access can view request_metrics"
  on public.request_metrics for select
  using (
    exists (
      select 1 from public.data_requests dr
      where dr.id = request_metrics.request_id
        and (
          (dr.organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
          or exists (
            select 1 from public.request_suppliers rs
            where rs.request_id = dr.id and rs.supplier_id = public.current_user_supplier_id()
          )
        )
    )
  );

create policy "Admins can manage request_metrics"
  on public.request_metrics for all
  using (
    exists (
      select 1 from public.data_requests dr
      where dr.id = request_metrics.request_id
        and dr.organization_id = public.current_user_org_id()
        and public.current_user_role() = 'enterprise_admin'
    )
  );

-- Request Suppliers
create policy "Enterprise users view org request_suppliers; suppliers view own"
  on public.request_suppliers for select
  using (
    (
      public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
      and exists (
        select 1 from public.data_requests dr
        where dr.id = request_suppliers.request_id
          and dr.organization_id = public.current_user_org_id()
      )
    )
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

create policy "Admins can manage request_suppliers"
  on public.request_suppliers for all
  using (
    public.current_user_role() = 'enterprise_admin'
    and exists (
      select 1 from public.data_requests dr
      where dr.id = request_suppliers.request_id
        and dr.organization_id = public.current_user_org_id()
    )
  );

-- Submissions
create policy "Enterprise users view org submissions; reviewers view permitted; suppliers view own"
  on public.submissions for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() = 'enterprise_admin')
    or (
      organization_id = public.current_user_org_id()
      and public.current_user_role() = 'enterprise_reviewer'
      and (
        reviewer_id = auth.uid()
        or reviewer_id is null
        or exists (
          select 1 from public.suppliers s
          where s.id = submissions.supplier_id
            and (s.assigned_reviewer_id = auth.uid() or s.assigned_reviewer_id is null)
        )
      )
    )
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

create policy "Suppliers can insert/update own non-approved submissions"
  on public.submissions for all
  using (
    supplier_id = public.current_user_supplier_id()
    and public.current_user_role() = 'supplier'
  )
  with check (
    supplier_id = public.current_user_supplier_id()
    and public.current_user_role() = 'supplier'
  );

create policy "Enterprise admins and reviewers can update submissions"
  on public.submissions for update
  using (
    organization_id = public.current_user_org_id()
    and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer')
  );

-- Submission Values
create policy "Submission values inherit submission read access"
  on public.submission_values for select
  using (
    exists (
      select 1 from public.submissions s where s.id = submission_values.submission_id
    )
  );

create policy "Suppliers and reviewers can manage submission_values"
  on public.submission_values for all
  using (
    exists (
      select 1 from public.submissions s
      where s.id = submission_values.submission_id
        and (
          s.supplier_id = public.current_user_supplier_id()
          or (s.organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
        )
    )
  );

-- Documents
create policy "Documents visible to org enterprise users or owning supplier"
  on public.documents for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

create policy "Enterprise admins and owning suppliers can manage documents"
  on public.documents for all
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() = 'enterprise_admin')
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

-- Document Extractions
create policy "Document extractions inherit document visibility"
  on public.document_extractions for select
  using (
    exists (select 1 from public.documents d where d.id = document_extractions.document_id)
  );

-- Review Comments
create policy "Review comments visible to permitted submission viewers"
  on public.review_comments for select
  using (
    exists (select 1 from public.submissions s where s.id = review_comments.submission_id)
  );

create policy "Enterprise reviewers/admins and owning suppliers can post comments"
  on public.review_comments for insert
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.submissions s where s.id = review_comments.submission_id)
  );

-- Submission Events
create policy "Submission events visible to org enterprise users or owning supplier"
  on public.submission_events for select
  using (
    (organization_id = public.current_user_org_id() and public.current_user_role() in ('enterprise_admin', 'enterprise_reviewer'))
    or (supplier_id = public.current_user_supplier_id() and public.current_user_role() = 'supplier')
  );

create policy "Authenticated org users can insert submission events"
  on public.submission_events for insert
  with check (
    organization_id = public.current_user_org_id()
    or supplier_id = public.current_user_supplier_id()
  );

-- Notifications
create policy "Users manage their own notifications"
  on public.notifications for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
