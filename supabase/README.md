# Supabase Setup Guide (JoineryLab Phase 1)

JoineryLab runs cleanly offline / in guest browser mode out of the box, and automatically upgrades to full cloud Auth, Postgres project persistence, version snapshots, Storage reference images, and server-side per-user AI quotas once Supabase is configured.

## 1. Create a Supabase Project
Create a free project at [supabase.com](https://supabase.com).

## 2. Apply the Database & Storage Migration
Open **SQL Editor** in your Supabase Dashboard and execute:
`supabase/migrations/001_initial_schema.sql`

This provisions:
- `public.profiles` (user units, stock standard, default kerf, owned workshop tools, onboarding state, daily AI build limit) + automatic signup trigger
- `public.projects` (cloud furniture blueprints with RLS)
- `public.project_versions` (immutable version history snapshots)
- `public.usage_events` (per-user Gemini token & daily quota ledger)
- `reference-images` private Storage bucket with per-user folder RLS

## 3. Configure Auth Redirect URLs
In **Authentication -> URL Configuration**:
- Set **Site URL** to `http://localhost:3000` (or your production domain)
- Add Redirect URL: `http://localhost:3000/auth/callback`
- (Optional) Enable Google OAuth under **Authentication -> Providers**

## 4. Add Environment Variables to `.env` or `.env.local`
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
# Legacy JWT anon key is also supported:
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Restart `npm run dev` and click **Sign In** in JoineryLab. Any existing guest projects in `localStorage` can be migrated to your cloud account in one click.
