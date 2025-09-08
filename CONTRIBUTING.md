# Contributing to Shotgun

Thank you for your interest in contributing! This project is a Bun-first monorepo (backend + frontend). Please follow the guidelines below to keep contributions smooth and secure.

## Development setup

Prerequisites
- Bun installed (https://bun.sh)

Install dependencies (repo root)
- bun install

Environment
- backend/.env — provider and Supabase settings (placeholders only, do not commit)
- frontend/.env — VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY

Running locally
- Backend dev: bun run dev:backend
- Frontend dev: bun run dev:frontend
- Both (parallel): bun run dev

Important
- Do not start servers in scripts or hooks automatically. Contributors should run commands explicitly.
- Do not commit secrets. Use placeholders like {{GOOGLE_API_KEY}}.
- Logging policy: log only error.message, never full error objects or payloads.

## Branch & PR workflow

- Create feature branches from main (e.g., feat/…, fix/…, docs/…)
- Keep PRs small and focused; draft PRs are welcome for early feedback
- Reference related issues in commit/PR descriptions (e.g., "Closes #123")

## Coding standards

- TypeScript-first; keep types strict and explicit where practical
- Follow existing patterns in each package
- Prefer small, composable functions; avoid leaking secrets into logs/errors
- Format and lint if configurations are present

## Testing changes

- Backend: exercise endpoints with curl.exe (Windows-friendly examples are in backend/README.md)
- Frontend: verify flows (login, generate, history) against your local backend

## Security and privacy

- Never include tokens, keys, or user data in issues/PRs/logs
- Report vulnerabilities privately (see SECURITY.md)

## Checklist for PRs

- [ ] Updated documentation (README, comments) as needed
- [ ] Windows-friendly examples included where applicable
- [ ] No secrets in code or docs; placeholders used
- [ ] Tested primary flows locally
- [ ] Logging follows policy (error.message only)
