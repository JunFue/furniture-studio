-- ============================================================================
-- JoineryLab Phase 1 — Supabase Postgres Schema, RLS & Storage Policies
-- Run this migration in your Supabase Project -> SQL Editor (or via supabase db push).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. User Profiles & Workshop Onboarding Preferences
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  preferred_units text not null default 'mm' check (preferred_units in ('mm', 'cm', 'm', 'in', 'ft')),
  stock_standard text not null default 'metric' check (stock_standard in ('metric', 'imperial')),
  default_kerf_mm numeric(5, 2) not null default 3.2,
  owned_tools text[] not null default array['circular_saw', 'pocket_hole_jig', 'dowel_jig']::text[],
  onboarding_completed boolean not null default false,
  daily_ai_limit integer not null default 15,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Automatically provision a profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Saved Furniture Projects
-- ----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_id text,
  name text not null,
  description text not null default '',
  blueprint jsonb not null,
  reference_image_path text,
  scale_anchor jsonb,
  history jsonb not null default '[]'::jsonb,
  is_public boolean not null default false,
  share_slug text unique,
  version_count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);

create unique index if not exists projects_user_local_id_uidx
  on public.projects (user_id, local_id)
  where local_id is not null;

alter table public.projects enable row level security;

drop policy if exists "Users can view own or public projects" on public.projects;
create policy "Users can view own or public projects"
  on public.projects for select
  using (auth.uid() = user_id or is_public = true);

drop policy if exists "Users can insert own projects" on public.projects;
create policy "Users can insert own projects"
  on public.projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own projects" on public.projects;
create policy "Users can update own projects"
  on public.projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own projects" on public.projects;
create policy "Users can delete own projects"
  on public.projects for delete
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Immutable Project Versions (Snapshots / Time Travel)
-- ----------------------------------------------------------------------------
create table if not exists public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version_number integer not null,
  label text not null default '',
  prompt text,
  engine text,
  blueprint jsonb not null,
  validation_errors integer not null default 0,
  validation_warnings integer not null default 0,
  token_usage jsonb,
  created_at timestamptz not null default now(),
  unique (project_id, version_number)
);

create index if not exists project_versions_project_idx
  on public.project_versions (project_id, version_number desc);

alter table public.project_versions enable row level security;

drop policy if exists "Users can view own project versions" on public.project_versions;
create policy "Users can view own project versions"
  on public.project_versions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own project versions" on public.project_versions;
create policy "Users can insert own project versions"
  on public.project_versions for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own project versions" on public.project_versions;
create policy "Users can delete own project versions"
  on public.project_versions for delete
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 4. Server-Side AI Usage & Per-User Daily Quota Ledger
-- ----------------------------------------------------------------------------
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  model text not null,
  mode text not null,
  prompt_tokens integer not null default 0,
  thoughts_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  total_tokens integer not null default 0,
  api_calls integer not null default 1,
  estimated_cost_usd numeric(10, 6) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists usage_events_user_created_idx
  on public.usage_events (user_id, created_at desc);

alter table public.usage_events enable row level security;

drop policy if exists "Users can view own usage events" on public.usage_events;
create policy "Users can view own usage events"
  on public.usage_events for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own usage events" on public.usage_events;
create policy "Users can insert own usage events"
  on public.usage_events for insert
  with check (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 5. Storage Bucket for Reference Photos (Private, Per-User Folder RLS)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reference-images',
  'reference-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Users can read own reference images" on storage.objects;
create policy "Users can read own reference images"
  on storage.objects for select
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own reference images" on storage.objects;
create policy "Users can upload own reference images"
  on storage.objects for insert
  with check (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own reference images" on storage.objects;
create policy "Users can update own reference images"
  on storage.objects for update
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own reference images" on storage.objects;
create policy "Users can delete own reference images"
  on storage.objects for delete
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
