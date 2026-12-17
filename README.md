# Verdant — Supplier Environmental Sustainability Management Platform

Enterprise Workspace built with Next.js App Router, TypeScript, Tailwind CSS v4, and Supabase.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.local.example` to `.env.local` and configure your Supabase project URL and anon key.
3. Run the SQL migrations in Supabase SQL Editor in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_security_hardening.sql`
   - `supabase/migrations/0003_storage_buckets.sql` (Storage buckets for logos, avatars, and supplier documents)
   - `supabase/migrations/0003_supplier_portal_policies.sql` (Supplier Portal & Review Workflow policies)
   - `supabase/migrations/0004_ai_scan_extraction.sql` (AI document scan extraction columns & storage rules)
   - `supabase/migrations/0004_supplier_invite_matching.sql` (Supplier portal auto-link fallback in `handle_new_user()`)
   - `supabase/migrations/0005_ensure_profile_and_backfill.sql` (Self-healing `ensure_my_profile()` RPC & existing user backfill)
   - `supabase/migrations/0006_grant_table_permissions.sql` (Schema/table grants for `authenticated` role with RLS enabled)
   - `supabase/migrations/0007_fix_data_requests_rls_recursion.sql` (Breaks circular RLS recursion between `data_requests` and `request_suppliers`)
4. *(Optional)* Add `RESEND_API_KEY` + `EMAIL_FROM` for outbound emails, and `SUPABASE_SERVICE_ROLE_KEY` if admins should create supplier login passwords directly.
5. Configure **Authentication -> URL Configuration** in Supabase with `http://localhost:3000/**`.
6. Start the development server:
   ```bash
   npm run dev
   ```

## Implemented Enterprise Workspace Routes

- **Authentication:** `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback`
- **Onboarding:** `/onboarding` (4-step setup wizard)
- **Dashboard:** `/dashboard`
- **Suppliers:** `/suppliers`, `/suppliers/[supplierId]`
- **Data Requests:** `/requests`, `/requests/new`, `/requests/[requestId]`
- **Submissions:** `/submissions` (links to shared review route `/submissions/[submissionId]`)
- **Reports & Analytics:** `/reports`, `/reports/supplier-data`
- **Settings:** `/settings/organization`, `/settings/users`, `/settings/profile`, `/settings/notifications`

## Verification

```bash
npm run typecheck
npm run build
```
