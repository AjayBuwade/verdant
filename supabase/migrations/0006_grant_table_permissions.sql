-- Verdant: Grant Schema, Table, Sequence, and Function Permissions for Supabase Data API
-- Fixes "permission denied for table ..." when tables were created without automatic Data API grants.
-- Row Level Security (RLS) remains enabled on every table to enforce strict org and role isolation.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Keep RLS enabled on all core tables (idempotent safety check)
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
