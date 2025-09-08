# Frontend (React + Vite + TanStack Router)

Modern React app with protected routes, a generator UI, history views, and a lightweight image annotator.

## Setup

Prerequisites
- Bun installed (https://bun.sh)

Install
- bun install

Run
- Dev server: bun run dev (served at http://localhost:5173)
- Build: bun run build (output: dist/)
- Preview: bun run preview
- Clean: bun run clean

Vite dev proxy
- Requests to /api are proxied to http://localhost:3000 (see vite.config.ts)
- Update target if backend port/origin changes

## Environment Variables (.env)

- VITE_SUPABASE_URL = https://your-project.supabase.co
- VITE_SUPABASE_ANON_KEY = {{your_anon_key}}

These initialize the Supabase client for auth. Do not commit secrets.

## Auth

- Supabase session is used for protected routes: /generate, /history, /history/:id
- The session access token is sent to the API as a Bearer token when needed
- Includes basic login and signup routes using Supabase email/password

## Generator

- POSTs multipart/form-data to /api/generate
- Inputs: prompt, optional references (up to 5), optional toggles (autoimprove, autolabel/autotag), and optional tag class selection
- Results: images appear in a grid; you can download each image and a JSON annotation; “Download All” provides images plus a consolidated annotations.json
- Bounding boxes: client offers quick display filters (confidence, NMS IoU) and a per-image toggle

## History

- /history lists prior generations for the authenticated user
- /history/:id shows a detailed view and supports updating label/tags and generating more from the same prompt

## Troubleshooting

- Backend not reachable → ensure it’s running at http://localhost:3000 (or update proxy)
- Missing env vars → set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
- Auth redirects → protected routes require a valid session; login first

## Notes

- Keep endpoints in sync with backend/README.md
- Logs follow the project rule: prefer logging error.message (no sensitive payloads)
