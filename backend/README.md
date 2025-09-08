# Backend (Bun + Hono)

Fast API server for image generation, optional realism analysis, optional auto-tagging with boxes, and optional Supabase persistence.

- Runtime: Bun
- Framework: Hono
- Logging policy: log only error.message; do not log full error objects or payloads

## Setup

Prerequisites
- Bun installed (https://bun.sh)

Install deps (from repo root or here)
- bun install

Run (pick what you need)
- Dev (watch): bun run dev (from repo root: bun run dev:backend)
- Start: bun run start (production runtime)
- Build: bun run build
- Clean: bun run clean

Default port: 3000 (override with PORT)
CORS: allows http://localhost:5173 by default (see cors() in index.ts)

## Environment Variables

Required for Google provider
- IMAGE_PROVIDER: placeholder | google (default placeholder)
- GOOGLE_API_KEY: required when IMAGE_PROVIDER=google

Optional knobs
- GOOGLE_IMAGE_MODEL: default gemini-2.5-flash-image-preview
- GOOGLE_ANALYZER_MODEL: default gemini-2.5-pro (realism)
- TAG_ANALYZER_MODEL: default gemini-2.5-pro (tagging)
- ANALYZER_PROVIDER: google | azure (defaults based on model selection)
- TAG_ANALYZER_PROVIDER: google | azure
- REALISM_MAX_RETRIES: default 2 (0..5)
- SUPABASE_URL, SUPABASE_ANON_KEY: if provided + caller is authenticated, results persist
- SIGNED_URL_TTL_SECONDS: default 3600
- PORT: default 3000

Example (PowerShell)
```powershell
$env:IMAGE_PROVIDER = 'google'
$env:GOOGLE_API_KEY = '{{GOOGLE_API_KEY}}'
$env:GOOGLE_IMAGE_MODEL = 'gemini-2.5-flash-image-preview'
$env:GOOGLE_ANALYZER_MODEL = 'gemini-2.5-pro'
$env:TAG_ANALYZER_MODEL = 'gemini-2.5-pro'
$env:SUPABASE_URL = '{{VITE_SUPABASE_URL}}'
$env:SUPABASE_ANON_KEY = '{{VITE_SUPABASE_ANON_KEY}}'
```

## API

Public endpoints
- GET /              → { message }
- GET /api/health    → { status, timestamp }
- GET /api/users     → demo users
- POST /api/users    → demo create (echoes data with id)

POST /api/generate (multipart/form-data)
Fields
- prompt (string, required)
- count (1..10, default 1)
- images (File[], optional references)
- outputMimeType: image/png | image/jpeg (optional)
- aspectRatio: 1:1 | 3:4 | 4:3 | 9:16 | 16:9 (optional)
- negativePrompt (string, optional)
- model (string, optional)
- useBasePrompt (boolean, default true)
- autoimprove (boolean, optional) → enables realism analysis + retries
- autolabel (boolean, optional) → include label per image
- autotag (boolean, optional) → run object tagging pass
- tagLabels (comma-separated) → label classes to detect
- tagMinConf (0..1, default 0.5), tagMinSize (0..1, default 0.02), tagNmsIou (0..1, default 0.4)
- maxRetries (0..5, overrides REALISM_MAX_RETRIES)

Behavior
- placeholder provider → deterministic SVG data URLs for local dev
- google provider → prefers Imagen (models.generateImages); Gemini (models.generateContent) fallback if needed
- autoimprove=true → run realism analysis (default Google) and retry non‑realistic up to max retries
- autotag=true → boxes via analyzer (Google or Azure); post-process filters + simple NMS

Response
- Unauthenticated → images: [{ id, mimeType, dataUrl, label?, realism?, tags? }]
- Authenticated (Supabase token) → persisted rows + Storage upload; return signedUrl instead of dataUrl

Authenticated endpoints (Bearer: Supabase session access token)
- GET /api/generations             → paginated list with signed URLs
- GET /api/generations/:id         → one generation + images
- GET /api/history                 → UX-friendly list
- GET /api/history/:id             → details + images
- PUT /api/images/:id/label        → set label
- PUT /api/images/:id/tags         → set tags (array of { label, confidence?, bbox })

Authorization header example
```http
Authorization: Bearer {{SUPABASE_ACCESS_TOKEN}}
```

## Supabase Persistence (optional)

See supabase/migrations/0001_init.sql for the complete schema, policies, and a Storage bucket migration, plus supabase/README.md for application instructions.

Tables (outline)
- generations: id (UUID), user_id (UUID), request_id (text), prompt (text), provider (text), model (text), options (jsonb), count (int), references_count (int), created_at (timestamptz default now())
- generation_images: id (UUID), generation_id (UUID), storage_path (text), mime_type (text), label (text), realism (text), tags (jsonb), created_at (timestamptz default now())

Minimal SQL (sketch)
```sql
create table if not exists generations (
  id uuid primary key,
  user_id uuid not null,
  request_id text,
  prompt text not null,
  provider text,
  model text,
  options jsonb,
  count int,
  references_count int,
  created_at timestamptz default now()
);
create table if not exists generation_images (
  id uuid primary key,
  generation_id uuid references generations(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  label text,
  realism text,
  tags jsonb,
  created_at timestamptz default now()
);
```

Storage
- Private bucket: generations
- Signed URLs created with SIGNED_URL_TTL_SECONDS (default 3600)

RLS (recommended)
- Add row-level security policies to restrict rows to auth.uid()

## Testing (PowerShell examples)

Health
```powershell
curl.exe http://localhost:3000/api/health
```

Placeholder generation
```powershell
curl.exe -X POST http://localhost:3000/api/generate `
  -F "prompt=Photo of a red cube on a gray seamless background" `
  -F "count=2"
```

Google generation (replace {{GOOGLE_API_KEY}} in env before running server)
```powershell
curl.exe -X POST http://localhost:3000/api/generate `
  -F "prompt=A cinematic photo of a corgi surfing at sunset" `
  -F "count=1" `
  -F "autoimprove=true"
```

With references
```powershell
curl.exe -X POST http://localhost:3000/api/generate `
  -F "prompt=Studio portrait of an astronaut, soft lighting" `
  -F "images=@C:\path\to\ref1.jpg" `
  -F "images=@C:\path\to\ref2.png"
```

Authenticated (Bearer token)
```powershell
$TOKEN = '{{SUPABASE_ACCESS_TOKEN}}'
curl.exe http://localhost:3000/api/history -H "Authorization: Bearer $TOKEN"
```
The response includes an `images` array with `dataUrl` values (`data:image/png;base64,...`). When `autoimprove=true`, each image includes `realism` and the backend will retry generation up to `maxRetries` times (or `REALISM_MAX_RETRIES`) until all images pass realism or attempts are exhausted. The response includes `ms` and `requestId` for correlation.
