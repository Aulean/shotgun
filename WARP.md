# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

Repository overview
- Monorepo managed by Bun workspaces with two packages:
  - backend: Bun + Hono API server
  - frontend: React + Vite + TanStack Router SPA
- Root package.json orchestrates both workspaces (scripts use --cwd to delegate).

Operational rules specific to this repo
- Never start the dev server unless the user explicitly asks. Do not run bun dev, bun run dev, start, or equivalents on your own.
- When adding or handling errors in code, prefer logging only the error message (not full objects) to avoid noisy or sensitive payloads.

Common commands
Setup
- Install all workspaces: bun install

Root scripts (span both workspaces)
- Build both apps: bun run build
- Build backend only: bun run build:backend
- Build frontend only: bun run build:frontend
- Start backend (production-style run): bun run start
- Clean build artifacts in both apps: bun run clean

Package-level scripts
Backend (./backend)
- Dev (watch): bun run --cwd backend dev
- Build (outputs ./backend/dist): bun run --cwd backend build
- Start (runs source index.ts): bun run --cwd backend start
- Clean: bun run --cwd backend clean

Frontend (./frontend)
- Dev server: bun run --cwd frontend dev
- Build (outputs ./frontend/dist): bun run --cwd frontend build
- Preview production build: bun run --cwd frontend preview
- Clean: bun run --cwd frontend clean

Testing and linting
- No test or lint scripts are configured in this repo at the moment. If you add them later, prefer workspace-aware scripts at the root (e.g., bun run test:backend) so they’re easy to invoke without changing directories.

High-level architecture and data flow
Backend (Bun + Hono)
- Entry: backend/index.ts
- Middleware: request logger and CORS. CORS is configured to allow the Vite dev server origin (http://localhost:5173) and common methods/headers.
- Endpoints:
  - GET / → simple JSON hello
  - GET /api/health → returns { status: 'ok', timestamp }
  - GET /api/users → returns an in-memory list (demo)
  - POST /api/users → accepts JSON body, returns created user (demo)
  - POST /api/generate → accepts multipart/form-data with prompt, count (1–10), and one or more images; returns generated placeholder images (deterministic via picsum.photos) as data URLs. No external secrets required in the current implementation.
- Server: Bun.serve with fetch: app.fetch. Port from PORT env or defaults to 3000.
- Error handling: errors are caught and only error.message is logged; responses include a generic error plus message.

Frontend (React + Vite + TanStack Router + React Query)
- Build tooling: Vite (vite.config.ts) with @vitejs/plugin-react and TanStack Router Vite plugin.
- Dev proxy: Vite proxies /api to http://localhost:3000, so the app can call fetch('/api/...') during development.
- Routing: File-based routes under frontend/src/routes using TanStack Router. The plugin generates a route tree (routeTree.gen) consumed in src/main.tsx.
  - __root.tsx defines the app shell (top nav, styles) and renders <Outlet/>.
  - index.tsx (/) shows a welcome and checks API health.
  - users.tsx (/users) lists and creates demo users via the API.
  - generate.tsx (/generate) uploads reference images and prompts the backend to “generate” placeholder images; includes download helpers.
  - about.tsx (/about) presents tech stack and getting-started hints.
- State/data: React Query is initialized in src/main.tsx and devtools are enabled.

Environment and ports
- Backend: PORT env variable (default 3000). Example: set PORT and start via bun run start.
- Frontend dev server: Vite on port 5173. During dev, /api requests are proxied to the backend on port 3000.

Notes on builds and running
- Backend build emits dist/, but the start script currently runs index.ts directly (not the dist output). Use bun run start for the backend. Use bun run preview:frontend to preview the built frontend.

Where to make common changes
- New API routes: backend/index.ts (Hono app)
- New UI routes/pages: frontend/src/routes (file-based routes picked up by the TanStack Router Vite plugin)
- Cross-cutting dev settings: vite.config.ts (frontend server/proxy), backend CORS (origin), and TypeScript configs in each package.

