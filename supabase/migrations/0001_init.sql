-- Supabase migration: initial schema for Shotgun
-- Creates tables for generations and generation_images, enables RLS, adds basic owner policies,
-- and creates a private Storage bucket for generated images.

-- Extensions (gen_random_uuid)
create extension if not exists pgcrypto with schema public;

-- Tables
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  request_id text,
  prompt text not null,
  provider text,
  model text,
  options jsonb,
  count int,
  references_count int,
  created_at timestamptz not null default now()
);

create table if not exists public.generation_images (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references public.generations(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  label text,
  realism text,
  tags jsonb,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists generation_images_generation_id_idx on public.generation_images(generation_id);
create index if not exists generations_user_id_created_at_idx on public.generations(user_id, created_at desc);

-- Row Level Security
alter table public.generations enable row level security;
alter table public.generation_images enable row level security;

-- Policies: generations (owner-only)
-- Select own rows
create policy if not exists generations_select_own
on public.generations for select
using (auth.uid() = user_id);

-- Insert must match auth.uid()
create policy if not exists generations_insert_own
on public.generations for insert
with check (auth.uid() = user_id);

-- Update own rows
create policy if not exists generations_update_own
on public.generations for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Delete own rows
create policy if not exists generations_delete_own
on public.generations for delete
using (auth.uid() = user_id);

-- Policies: generation_images (owner via parent)
-- Helper predicate: caller owns parent generation
-- We inline the check with an exists() subquery.
create policy if not exists generation_images_select_own
on public.generation_images for select
using (
  exists (
    select 1 from public.generations g
    where g.id = generation_images.generation_id
      and g.user_id = auth.uid()
  )
);

create policy if not exists generation_images_insert_own
on public.generation_images for insert
with check (
  exists (
    select 1 from public.generations g
    where g.id = generation_id
      and g.user_id = auth.uid()
  )
);

create policy if not exists generation_images_update_own
on public.generation_images for update
using (
  exists (
    select 1 from public.generations g
    where g.id = generation_images.generation_id
      and g.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.generations g
    where g.id = generation_images.generation_id
      and g.user_id = auth.uid()
  )
);

create policy if not exists generation_images_delete_own
on public.generation_images for delete
using (
  exists (
    select 1 from public.generations g
    where g.id = generation_images.generation_id
      and g.user_id = auth.uid()
  )
);

-- Storage: private bucket for generated images
-- This creates the bucket; no public policies are added here. The backend returns signed URLs.
-- Run only once; it is safe if it already exists.
select
  case
    when exists (
      select 1 from storage.buckets where id = 'generations'
    ) then null
    else (
      select storage.create_bucket('generations', public => false)
    )
  end;
