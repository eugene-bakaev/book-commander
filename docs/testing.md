# Testing

Two layers: **Vitest** for unit + GraphQL integration tests, and
**Playwright** for end-to-end browser flows. Both hit a real Postgres
(the hermetic test DB on port 5433).

No mocks of Prisma. No mocks of the schema. The DB catches the bugs
mocks would hide.

## Test database

- Container: `docker-compose.test.yml`, Postgres 16-alpine on port
  5433, **`tmpfs`** for the data volume — no on-disk persistence.
- `pnpm test` does
  `docker compose -f docker-compose.test.yml up -d && dotenv -e .env.test
  -- vitest run`.
- `tests/setup.ts` runs `prisma migrate deploy` once at `beforeAll` and
  truncates the business + auth tables in dependency order in
  `beforeEach`.

The same DB is used by Playwright (the Next dev server spawned by
`playwright.config.ts` reads `.env.test`).

## Vitest

`vitest.config.ts`:

```ts
export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    pool: "forks",
    fileParallelism: false,
    passWithNoTests: true,
    exclude: ["node_modules/**", "e2e/**"],
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
```

Single fork is deliberate — the whole suite shares one DB and must not
race.

### What's tested where

```
tests/
  setup.ts                # migration + per-test truncation
  lib/
    workspace.test.ts     # provisionDefaultWorkspace happy + idempotent + name fallback
    procedures.test.ts    # CRUD + workspace isolation + delete-with-bookings
    customers.test.ts     # CRUD + stats + upcoming/past lists + workspace isolation
    bookings.test.ts      # CRUD + multiple procedures + conflicts + workspace isolation + invalid input
  graphql/
    context.test.ts       # buildContext: 401 on no session, returns ctx, repairs missing default workspace
    resolvers.test.ts     # me, currentWorkspace via in-memory Yoga
    customers.test.ts     # customers / customer query, stats, upcoming/past
    bookings.test.ts      # bookings(from, to) query
    procedures.test.ts    # procedures query
```

### Patterns

- **Use the lib functions directly.** Don't construct an HTTP request
  for unit tests. The GraphQL tests use an in-memory Yoga (no HTTP).
- **`makeUser()` / `makeCustomer()` helpers** stay inline in each test
  file rather than living in a shared fixtures module — the tests are
  short enough that the indirection costs more than it saves.
- **One `describe` per function.** One `it` per case (happy path,
  validation error, isolation, idempotency).
- **Always include a workspace-isolation case** for any function that
  takes a workspace-scoped ID. The bug it catches (cross-workspace ID
  silently returning a row) is a tenant leak.

### Running

```bash
pnpm test                                  # whole suite
pnpm test tests/lib/bookings.test.ts       # one file
pnpm test -- -t "createBooking"            # by name
pnpm test:watch                            # watch mode
pnpm test:ci                               # CI mode (no docker compose)
```

## Playwright

`playwright.config.ts`:

```ts
export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://localhost:3000", viewport: { width: 390, height: 844 } },
  webServer: {
    command: "dotenv -e .env.test -- next dev --port 3000",
    port: 3000,
    timeout: 120_000,
  },
  // …
});
```

- **Mobile-sized viewport** (390×844, iPhone 14-ish) by default — the
  app is mobile-first.
- **Single port (3000)** for both `pnpm dev` and the Playwright
  `webServer`. Stop `pnpm dev` before running `pnpm e2e`; they bind the
  same port. The DBs differ (5432 vs 5433), so the only collision is
  HTTP.

### Auth bypass

Google OAuth in E2E is not realistic. `e2e/fixtures.ts#signInAs(email,
name)`:

1. Upserts a `User`.
2. Inlines the same workspace-provisioning transaction
   (`provisionDefaultWorkspace` logic, copied verbatim — Playwright's
   runtime doesn't import TS source paths cleanly).
3. Inserts a `Session` row with a fresh random `sessionToken`.
4. `context.addCookies([{ name: "authjs.session-token", ... }])`.

The app's auth code is unchanged — `auth()` looks up the session in the
DB the same way it does in production. This avoids the v5-beta-flavored
problems of a custom test-only Credentials provider.

### What's tested where

```
e2e/
  fixtures.ts             # signInAs + extended test helper
  smoke.spec.ts           # signed-in user lands on dashboard, sees workspace, signs out
  procedures.spec.ts      # CRUD: create, edit, delete
  customers.spec.ts       # CRUD: create, edit, delete
  calendar.spec.ts        # CRUD + multiple procedures + conflict path + day nav + inline + new customer
```

### Patterns

- **One comprehensive spec per feature**, covering the happy path
  end-to-end (create → edit → delete → any conflict path). A swarm of
  small specs is more brittle and slower.
- **`data-testid` attributes** for selectors. The shape is documented in
  the relevant `docs/superpowers/specs/*.md`. Avoid querying by visible
  text where possible — text changes break tests.
- **Pre-seed minimal data via direct DB writes**, not by driving through
  the UI, when the test isn't *about* creating that data. The `calendar`
  spec seeds a customer + procedures directly so it can focus on
  bookings.

### Running

```bash
pnpm e2e                                # whole suite, headless
pnpm e2e e2e/calendar.spec.ts           # one file
pnpm e2e --grep "create a booking"      # by name
pnpm e2e:ui                             # interactive UI mode
```

The `webServer` config spins up `next dev` automatically and tears it
down when the run finishes.

## CI

`.github/workflows/ci.yml` runs the entire bar on every push and PR:

```
postgres:16-alpine service on port 5433
   ↓
pnpm install --frozen-lockfile
prisma migrate deploy
pnpm typecheck
pnpm lint
pnpm test:ci
pnpm build
playwright install --with-deps chromium
pnpm e2e
```

Everything must exit 0. CI uses `pnpm/action-setup` *without* a
`version:` field so it picks up the `packageManager` from
`package.json` — keep it that way to avoid pnpm version skew.

## Anti-patterns to avoid

- **Mocking Prisma** — the integration tests are fast enough that mocks
  buy nothing and lose schema-drift detection.
- **Sharing state between tests** — every test starts from a truncated
  DB. Don't seed in `beforeAll` for "the rest of the suite to use".
- **Querying by visible text in Playwright** — labels change, layouts
  reflow. Use `data-testid` for stable selectors.
- **Skipping the workspace-isolation case** when adding a lib test —
  this is the one bug pattern that's actively dangerous.

## Cross-references

- [data-model.md](./data-model.md#migration-order-matters-in-tests) —
  why the truncation order in `tests/setup.ts` matters.
- [auth.md](./auth.md#testing-auth) — Playwright auth bypass detail.
- [WORKFLOW.md](../WORKFLOW.md#run-a-single-test) — running individual
  tests.
