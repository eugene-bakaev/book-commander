# Book Commander

Mobile-first booking app for beauty masters.

## Local setup

1. `cp .env.example .env.local` and fill in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (see `docs/superpowers/specs/2026-04-24-foundation-auth-design.md`).
2. `docker compose -f docker-compose.dev.yml up -d`
3. `pnpm install`
4. `pnpm prisma:migrate`
5. `pnpm dev` → http://localhost:3000

## Scripts

- `pnpm dev` — Next dev server
- `pnpm test` — vitest (boots test Postgres)
- `pnpm e2e` — Playwright smoke tests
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
