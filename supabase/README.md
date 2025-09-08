# Supabase Migrations

This folder contains SQL migrations for setting up the backend persistence used by Shotgun.

What it creates
- Tables: public.generations and public.generation_images
- Indexes for common queries
- Row Level Security (RLS) enabled with owner-only policies
- Private Storage bucket named generations

How to apply

Option A — Supabase SQL editor
1) Open your Supabase project → SQL → New query
2) Paste the contents of migrations/0001_init.sql
3) Run and verify tables and bucket exist

Option B — psql (replace placeholders)
```powershell
psql "postgres://postgres:{{PASSWORD}}@{{HOST}}:5432/postgres" -f supabase/migrations/0001_init.sql
```

Notes
- Storage bucket is private; the backend creates signed URLs for clients.
- Policies restrict data to the authenticated user (auth.uid()).
- Tables use gen_random_uuid() for IDs (pgcrypto extension).
