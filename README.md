# Book Commander

Mobile-first booking app for beauty masters.

## Local setup

1. `cp .env.example .env.local` and fill in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (see `docs/superpowers/specs/2026-04-24-foundation-auth-design.md`).
2. `docker compose -f docker-compose.dev.yml up -d postgres`
3. `pnpm install`
4. `pnpm prisma:migrate`
5. `pnpm dev` → http://localhost:3000

## Docker

| Command | What it does |
|---|---|
| `docker compose -f docker-compose.dev.yml up -d postgres` | Dev DB only (port 5432) — use alongside `pnpm dev` |
| `docker compose -f docker-compose.dev.yml up -d` | Full app in Docker (DB + Next.js on port 3000) |
| `docker compose -f docker-compose.dev.yml up -d --force-recreate app` | Restart app container only (keeps DB data) |
| `docker compose -f docker-compose.dev.yml down` | Stop dev containers |
| `docker compose -f docker-compose.test.yml up -d` | Test DB only (port 5433) — started automatically by `pnpm test` and `pnpm e2e` |
| `docker compose -f docker-compose.test.yml down` | Stop test DB |

> **Note:** If you have a system PostgreSQL (e.g. Homebrew `postgresql@16`) running on port 5432, stop it first — it will intercept connections meant for the Docker container. Run `brew services stop postgresql@16`.

## Scripts

- `pnpm dev` — Next dev server
- `pnpm test` — vitest (boots test Postgres)
- `pnpm e2e` — Playwright smoke tests (boots test Postgres)
- `pnpm typecheck` / `pnpm lint` / `pnpm build`
- `pnpm prisma:migrate` — create a new migration against the dev DB

## Deploying

Connected to Vercel. Pushes to `main` auto-deploy. Required env vars in Vercel dashboard:

- `DATABASE_URL` (Neon pooled)
- `DIRECT_URL` (Neon direct)
- `AUTH_SECRET`
- `AUTH_URL` (production URL)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

`vercel-build` runs `prisma migrate deploy` before `next build` on every deploy.
