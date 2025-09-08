# 🚁 Shotgun

An open-source monorepo template for building image-generation workflows with a Bun + Hono backend and a React + Vite + TanStack Router frontend. It supports Google GenAI image models, optional realism checks, optional auto-tagging with bounding boxes, and optional persistence to Supabase (Postgres + Storage) with signed URLs.

• This repo favors clear, quiet logs. Per project rule: only log error.message, never full error objects.

## ✨ Features

- Bun-first monorepo with shared root scripts and workspaces
- Hono API on Bun with CORS, structured JSON responses, and helpful errors
- React + Vite + TanStack Router frontend with protected routes and a simple annotator
- Image generation
  - Placeholder provider for local dev (no secrets required)
  - Google provider via @google/genai (Imagen models and Gemini fallback)
  - Optional autoimprove loop with realism analysis and retries
  - Optional auto-tagging with bounding boxes (Google or Azure analyzers), with basic NMS
- Supabase integration (optional)
  - Auth (Bearer token from Supabase session)
  - Postgres tables for “generations” and “generation_images”
  - Private storage bucket and signed URLs for images
- Windows-friendly examples (curl.exe) and docs

## 🧭 Architecture

```mermaid
flowchart LR
  subgraph Frontend [Frontend (React + Vite)]
    UI[Generator UI\nHistory UI\nAuth (Supabase)]
  end

  subgraph DevProxy [Vite Dev Proxy]
  end

  subgraph Backend [Backend (Bun + Hono)]
    API[/REST Endpoints\n/ /api/health\n/ /api/generate\n/ /api/history/…/]
  end

  subgraph Providers [AI Providers]
    GG[Google GenAI\nImagen/Gemini]
    AZ[Azure (ai-sdk)\n(optional)]
  end

  subgraph Supabase [Supabase (optional)]
    SBAuth[(Auth)]
    SBDB[(Postgres\n generations, generation_images)]
    SBStore[(Storage\n bucket: generations)]
  end

  UI -->|/api (proxy)| DevProxy --> API
  API -->|generate images| GG
  API -. optional .-> AZ
  API <-->|Bearer token| SBAuth
  API --> SBDB
  API --> SBStore
  SBStore -->|signed URL| API --> UI
```

## 🏗️ Project Structure

```
shotgun/
├─ backend/              # Hono API server (Bun)
│  ├─ index.ts           # Main server
│  ├─ package.json
│  └─ tsconfig.json
├─ frontend/             # React + Vite app
│  ├─ index.html
│  ├─ src/
│  │  └─ routes/         # TanStack Router file-based routes
│  ├─ vite.config.ts     # Dev proxy /api -> http://localhost:3000
│  └─ package.json
├─ .github/              # Issue/PR templates
├─ LICENSE               # MIT
├─ CONTRIBUTING.md
├─ CODE_OF_CONDUCT.md
├─ SECURITY.md
├─ package.json          # Root workspaces + scripts
└─ README.md             # You are here
```

## 🚀 Quick Start

Prerequisites
- Bun installed (see https://bun.sh/)

Installation (from repo root)
- bun install

Development (run what you need; nothing starts automatically)
- Backend dev: bun run dev:backend
- Frontend dev: bun run dev:frontend
- Both (parallel): bun run dev

Defaults
- Backend: http://localhost:3000 (env PORT to change)
- Frontend: http://localhost:5173 (Vite dev)
- Dev proxy: frontend proxies /api to backend

Build & Run (production)
- Build all: bun run build
- Start backend: bun run start
- Clean: bun run clean

## 🔐 Environment Setup

Backend (.env or environment)
- IMAGE_PROVIDER: placeholder | google (default placeholder)
- GOOGLE_API_KEY: required if IMAGE_PROVIDER=google
- GOOGLE_IMAGE_MODEL: default gemini-2.5-flash-image-preview (Imagen names vary)
- GOOGLE_ANALYZER_MODEL: default gemini-2.5-pro (realism)
- TAG_ANALYZER_MODEL: default gemini-2.5-pro (tagging)
- ANALYZER_PROVIDER: google | azure (optional; picks which analyzer stack)
- TAG_ANALYZER_PROVIDER: google | azure (optional)
- REALISM_MAX_RETRIES: default 2 (0..5)
- SUPABASE_URL, SUPABASE_ANON_KEY: optional; if present + Bearer token supplied, results persist
- SIGNED_URL_TTL_SECONDS: signed URL lifetime, default 3600
- PORT: backend port (default 3000)

Frontend (.env)
- VITE_SUPABASE_URL
- VITE_SUPABASE_ANON_KEY

Secrets are never committed. Use placeholders in examples.

## 🧪 How It Works (generate)

- POST /api/generate accepts multipart/form-data
  - prompt (string, required)
  - count (1..10, default 1)
  - images (File[], optional references)
  - options: model, outputMimeType, aspectRatio, negativePrompt, autoimprove, autolabel, autotag, tagLabels, etc.
- Providers
  - placeholder: returns deterministic SVG data URLs (great for local dev)
  - google: uses Imagen (models.generateImages) or Gemini (models.generateContent) with fallback
- Autoimprove
  - When enabled, realism is analyzed (default Google Gemini) and non‑realistic results are retried up to REALISM_MAX_RETRIES
- Autotag
  - Optional per‑image object boxes with labels (Google or Azure analyzers). Basic post‑processing applies thresholds and a simple NMS.
- Persistence
  - If caller is authenticated (Supabase session token as Bearer), images are uploaded to a private Storage bucket and signed URLs are returned. Otherwise, data URLs are returned.

More details in backend/README.md and frontend/README.md.

## 🤝 Contributing

Please read CONTRIBUTING.md and CODE_OF_CONDUCT.md before submitting PRs. Windows-friendly instructions are included. Keep logs minimal (error.message only).

## 🔒 Security

Report vulnerabilities privately as described in SECURITY.md. Do not include secrets in issues.

## 📄 License

MIT © Shotgun Contributors
