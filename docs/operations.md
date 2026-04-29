# Operations

Deploy pipeline, environments, env vars, CI.

## Environments

| Environment | Database | Host | Notes |
|---|---|---|---|
| Local dev | Docker Postgres on port 5432 (`docker-compose.dev.yml`, persistent volume) | `next dev` on 3000 | `.env.local` |
| Local test | Docker Postgres on port 5433 (`docker-compose.test.yml`, tmpfs) | `next dev` on 3000 (Playwright), or none (Vitest) | `.env.test` |
| CI | Postgres-as-service on port 5433 | `next dev` on 3000 (Playwright job) | env vars set in workflow |
| Production | Neon, branch `main` | Vercel | env vars in Vercel dashboard |

Optionally a Neon `dev` branch can back local development if you'd
rather avoid Docker. The repo defaults to Docker locally because it
keeps reset/wipe trivial.

## Environment variables

### Production / CI / dev — shared

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (pooled in prod) |
| `DIRECT_URL` | Direct Postgres connection string (for migrations) |
| `AUTH_SECRET` | Auth.js signing secret (`openssl rand -base64 32`) |
| `AUTH_URL` | Base URL of the app (`http://localhost:3000` for local + tests, the Vercel host in prod) |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |

`.env.example` is the canonical template; copy to `.env.local` and fill
the real values.

### Test-only

`.env.test` includes:

```
DATABASE_URL=postgresql://bc:bc@localhost:5433/book_commander_test
DIRECT_URL=postgresql://bc:bc@localhost:5433/book_commander_test
AUTH_SECRET=test-secret-not-used-for-real
AUTH_URL=http://localhost:3000
NODE_ENV=test
```

Both `pnpm dev` and Playwright's `webServer` bind port 3000 — stop
`pnpm dev` before running `pnpm e2e`. The DBs differ (5432 vs 5433), so
the only collision is the HTTP port itself.

## Deploy pipeline

```
push to main
   │
   ▼
GitHub Actions (.github/workflows/ci.yml)
   ├─ pnpm install --frozen-lockfile
   ├─ prisma migrate deploy
   ├─ typecheck / lint / test:ci
   ├─ build
   └─ playwright install + e2e
   │
   ▼ (if green)
Vercel (auto-deploy)
   ├─ vercel-build:  prisma migrate deploy && next build
   ├─ runtime: Node (no edge)
   └─ live at AUTH_URL
```

Vercel and CI are independent — Vercel doesn't wait for CI to pass.
Practically, the main branch is protected and PRs require green CI
before merging, so a deploy follows green CI by definition.

## Vercel configuration

- **Framework preset:** Next.js (auto-detected).
- **Build command:** `pnpm vercel-build` (which is
  `prisma migrate deploy && next build`).
- **Install command:** default (`pnpm install`).
- **Output:** default.
- **Environment variables:** set in the dashboard for the Production
  environment. Preview deploys can share the same DB or use a Neon
  branch — currently they use main; long-term, switch previews to a
  Neon branch when there's traffic.

### Domain + AUTH_URL

`AUTH_URL` must match the live URL exactly (no trailing slash). Update
it after the first successful deploy if Vercel assigns the URL only
afterwards.

## Neon

Two branches:

- `main` — the production database (used by Vercel).
- `dev` — optional, for cloud-backed local development.

`DATABASE_URL` uses the **pooled** connection string (with
`?pgbouncer=true&connection_limit=N`). `DIRECT_URL` uses the **direct**
connection (used only by Prisma migrations, which need a real
connection for advisory locks).

Backups are Neon's automatic ones. Manual snapshots before risky
migrations are recommended (Neon UI → Branches → "Create branch from
this branch").

## Google Cloud Console

OAuth client (web application) needs both redirect URIs registered:

- `http://localhost:3000/api/auth/callback/google` (dev)
- `https://<your-vercel-host>/api/auth/callback/google` (prod)

When `AUTH_URL` changes (e.g., adding a custom domain), add the new
redirect URI **before** flipping `AUTH_URL` in Vercel — otherwise sign-in
will 500 with "redirect_uri_mismatch".

## Migrations in production

`vercel-build` runs `prisma migrate deploy` before `next build`. So:

- **Migrations are atomic with the deploy.** A failed migration fails
  the build, the previous version stays live.
- **Never edit a deployed migration.** Write a follow-up migration to
  fix it. Prisma tracks applied migrations in `_prisma_migrations`; out-
  of-band edits will desync that table.
- **Long migrations need care.** Vercel build timeouts apply. For
  anything that touches > 10k rows, run the migration manually from a
  local connection to `DIRECT_URL`, then commit the migration file
  (which `migrate deploy` will then mark as already-applied).

## CI workflow

`.github/workflows/ci.yml`:

- Postgres-as-service on port 5433 (matches `.env.test`).
- `pnpm/action-setup@v4` **without** a `version:` field — picks up
  `packageManager` from `package.json`. Don't hardcode a version; keeps
  CI in lockstep with local pnpm bumps.
- `pnpm test:ci` (rather than `pnpm test`) skips the
  `docker compose up -d` because Postgres is provided as a service.

## Observability

Currently nothing — no Sentry, no APM. The first real user traffic is
the trigger to add Sentry (see
`docs/superpowers/specs/2026-04-24-foundation-auth-design.md` open
questions).

Vercel's request logs and build logs are the only available signal.

## Capacitor (future)

The app is engineered to be packageable as a Capacitor/Android shell.
The relevant constraints (no middleware, no edge runtime, stable HTTP
paths, cookie auth + future mobile-scheme callback) are described in
[ARCHITECTURE.md#capacitor-friendliness](../ARCHITECTURE.md#capacitor-friendliness).

When that work lands:

- Add `capacitor.config.ts` and a `mobile/` build target.
- Add the mobile redirect URI to Google Cloud (`com.bookcommander://...`
  or similar).
- Vercel hosts the API; the Capacitor shell embeds a WebView pointed at
  it.

No DB or auth changes required.

## Cross-references

- [auth.md](./auth.md#production-gotchas) — Auth.js prod gotchas.
- [testing.md](./testing.md#ci) — CI test layer.
- [data-model.md](./data-model.md) — schema & migrations.
