# ARCHITECTURE.md

How the pieces fit together. If you're new to the repo, read
[AGENTS.md](./AGENTS.md) first for the operating rules — this document
explains *why* those rules exist and how the code is laid out underneath
them.

## Big picture

```
                ┌───────────────────────────────────────────────┐
                │                  Browser (UI)                  │
                │ Server Components + Client islands (React 19) │
                └───────────────┬───────────────────────────────┘
                  reads (GraphQL)│         │ writes (Server Action)
                                ▼         ▼
                  ┌──────────────────┐  ┌────────────────────────┐
                  │  /api/graphql    │  │  Server Actions        │
                  │  (Yoga + Pothos) │  │  (src/app/.../actions) │
                  └────────┬─────────┘  └──────────┬─────────────┘
                            │                       │
                            └──────┬────────────────┘
                                  ▼
                  ┌───────────────────────────────────┐
                  │   Lib functions (src/lib/*.ts)    │
                  │   pure (ctx, args) ⇒ data         │
                  │   workspace-scoped, validated     │
                  └────────────────┬──────────────────┘
                                  ▼
                  ┌───────────────────────────────────┐
                  │   Prisma Client (Postgres)        │
                  └───────────────────────────────────┘

                          ┌──────────────────────┐
                          │     Auth.js v5       │
                          │ /api/auth/[…nextauth]│
                          │ DB sessions          │
                          └──────────────────────┘
```

Two paths in, one path out:

- **Reads** flow `UI → GraphQL → lib → Prisma`.
- **Writes** flow `UI → server action → lib → Prisma`.
- **Auth** is orthogonal: every entry point calls `auth()` from
  `src/lib/auth.ts`, and either redirects (in pages) or returns 401 (in
  the GraphQL handler) when there is no session.

The lib layer is the choke point: workspace scoping, validation, and
business invariants all live there. Adding a new feature means adding a
file to `src/lib/`, a Pothos type, a server actions file, and a page.

## Layers in detail

### UI — `src/app/` and `src/components/`

The App Router has two route groups:

- `(auth)/` for public routes (`/sign-in`).
- `(app)/` for everything that needs a session. Its layout
  (`src/app/(app)/layout.tsx`) is the **single auth guard**: it calls
  `auth()`, redirects to `/sign-in` on no session, and otherwise renders
  the `AppShell` with the user's name + workspace.

Pages are server components that:

1. Resolve route inputs (`await searchParams`, `await cookies()`).
2. Build a GraphQL client via `serverGraphQLClient()`.
3. Issue **one** request that fetches everything the page needs.
4. Render a client wrapper, passing the data and the relevant server
   actions as props.

Client wrappers (e.g. `CalendarClient`, `CustomersList`) own dialog state,
URL navigation, and any optimistic UI. They never import Prisma or the
GraphQL client; they re-fetch data via `router.refresh()` after a
successful action because the action calls `revalidatePath()`.

`src/components/ui/` is shadcn output — copies of Base UI / Radix
primitives that the repo owns and may freely edit. `src/components/`
proper is for app-specific reusable widgets (`AppShell`, `BottomTabBar`,
`SideNav`, `BookingRow`, dialogs).

### GraphQL — `src/graphql/` and `src/app/api/graphql/route.ts`

Schema is built with **Pothos**. Each domain type (`User`, `Workspace`,
`Procedure`, `Customer`, `Booking`) lives in its own module under
`src/graphql/types/` and registers itself by importing the shared
`builder`. `src/graphql/schema.ts` imports each module for side-effects,
then calls `builder.toSchema()`.

Resolvers are thin: they delegate to functions in `src/lib/<feature>.ts`,
which already know how to scope to `ctx.workspaceId`. Because the lib
functions accept the same `GraphQLContext` shape that resolvers receive,
there's no glue layer between them.

`src/app/api/graphql/route.ts` wires GraphQL Yoga to Next.js:

- Calls `auth()` to get the session.
- Calls `buildContext(session)` from `src/graphql/context.ts`. If no
  session, that throws `UnauthenticatedError` and the handler returns HTTP
  401 — **the only authorization check in the GraphQL layer**.
- Passes the resolved context (`{ userId, workspaceId, prisma }`) into
  `yoga.handle(req, ctx)`.

There is a single custom scalar, `DateTime`, registered in
`src/graphql/builder.ts`. It serializes any `Date` to ISO-8601 and parses
strings back into `Date`s.

There are **no GraphQL mutations**. Writes are server actions; this is a
deliberate constraint. The benefit is a single read API surface that can
later be exposed to a Capacitor/mobile shell without also exposing a
write API.

### Server actions — `src/app/(app)/<feature>/actions.ts`

One actions file per feature. Each exports a small set of `"use server"`
functions:

- A `_prev`-first signature so they compose with `useActionState`.
- Parsing via `parseRequiredString | parseRequiredInt | parseRequiredDate`
  from `src/lib/server-actions.ts` (these throw `ValidationError`).
- A call into the relevant lib function with `await getActionContext()`.
- `revalidatePath("/<route>")` on success.
- A try/catch that maps `ValidationError | NotFoundError` to
  `{ ok: false, error }` via `mapKnownErrorToResult`.

The `getActionContext()` helper reuses the same `buildContext` machinery
the GraphQL handler uses, so server actions go through the same
authorization path. If there's no session, it `redirect("/sign-in")`s.

### Lib — `src/lib/`

This is the heart of the app. Each feature has a file
(`bookings.ts`, `customers.ts`, `procedures.ts`) that exposes pure
`(ctx, args)` functions returning Prisma rows or domain shapes.

Patterns enforced here:

- Every read includes `where: { workspaceId: ctx.workspaceId, ... }`.
- Every write goes through the same scoping (and uses `findFirst` first
  to confirm the row belongs to the workspace before mutating).
- Validation helpers (`validateName`, `validatePrice`, `validateDuration`,
  `normalizeNotes`, …) throw `ValidationError`.
- Cross-workspace lookups return `null` from `getX` or throw
  `NotFoundError` from `updateX`/`deleteX`.

Auxiliary modules:

- `prisma.ts` — Prisma Client singleton (handles dev hot-reload).
- `auth.ts` — Auth.js configuration (Google + Prisma adapter +
  `createUser` event that auto-provisions a workspace).
- `workspace.ts` — `provisionDefaultWorkspace(userId)`, idempotent in a
  single Prisma `$transaction`.
- `graphql-client.ts` — `serverGraphQLClient()` builds a graphql-request
  client that forwards the incoming `cookie` header so the GraphQL
  endpoint sees the same session. The base URL is derived from the
  incoming `host` header so it works regardless of which port `next dev`
  is on.
- `server-actions.ts` — `getActionContext`, `mapKnownErrorToResult`, and
  the `parseRequired*` parsers shared by every actions file.
- `errors.ts` — `ValidationError`, `NotFoundError`.
- `calendar-tz.ts` — IANA timezone helpers (see
  [docs/timezones.md](./docs/timezones.md)).

### Database — Prisma + Postgres

`prisma/schema.prisma` is the source of truth. Migrations live under
`prisma/migrations/` and are checked in. Local dev uses a Docker Postgres
on port 5432 (`docker-compose.dev.yml`); tests use a separate Docker
Postgres on port 5433 (`docker-compose.test.yml`); production uses Neon
with both pooled (`DATABASE_URL`) and direct (`DIRECT_URL`) URLs.

The Prisma generator emits `@prisma/client`; `pnpm postinstall` runs
`prisma generate` automatically.

Detailed model walk-through: [docs/data-model.md](./docs/data-model.md).

### Auth — Auth.js v5 beta

`src/lib/auth.ts` is the only `NextAuth(...)` call site. It exports
`{ handlers, auth, signIn, signOut }`:

- `handlers` is re-exported from `src/app/api/auth/[...nextauth]/route.ts`.
- `auth()` is called by every `(app)/` page/layout that needs the user,
  and by `getActionContext()` and the GraphQL handler.
- `signOut` is wrapped in a server action inside `AppShell.tsx`.
- `signIn` is called from the client `SignInButton.tsx`.

Sessions are **database-backed** (not JWT) for trivial revocation, smaller
cookies, and straightforward Prisma adapter integration. Trade-off: one
DB read per request — fine at this scale.

On first sign-in, the Auth.js `events.createUser` hook fires and calls
`provisionDefaultWorkspace(user.id)` from `src/lib/workspace.ts`, which in
a single transaction creates a Workspace + Membership + sets
`User.defaultWorkspaceId`. Idempotent — calling it twice never produces a
second workspace.

`buildContext` defensively re-runs the provisioner if it ever finds a user
without a `defaultWorkspaceId` (shouldn't happen but guards against a
race in the OAuth callback).

Detailed walk-through: [docs/auth.md](./docs/auth.md).

## Workspace isolation invariant

Every business entity (`Procedure`, `Customer`, `Booking`) carries a
`workspaceId` FK. Every lib function reads/writes only rows where
`workspaceId === ctx.workspaceId`. Cross-workspace IDs are
indistinguishable from "not found" — both result in `NotFoundError` (for
mutations) or `null` (for `getX`).

This is enforced **in application code, not via Postgres RLS**. The trade
is simplicity (no policy DSL, easy to reason about in tests) at the cost
of vigilance (one missing `workspaceId` filter is a tenant-leak bug).
Vitest tests for each lib file include an "isolation" case that proves
cross-workspace IDs don't leak.

## Test architecture

Two layers, both hitting real Postgres:

- **Vitest (`tests/`)** runs unit-ish tests on lib functions and
  integration-ish tests on the GraphQL schema. Single fork
  (`fileParallelism: false`) because the suite shares one DB and must not
  race. `tests/setup.ts` truncates every business table in dependency
  order before each test, then `prisma migrate deploy`s once at
  `beforeAll`.
- **Playwright (`e2e/`)** runs full-stack tests against `pnpm dev`
  (started by the Playwright `webServer` config) on **port 3001**, using
  the same hermetic test DB. Auth bypasses Google entirely:
  `e2e/fixtures.ts` provisions a User + Workspace and inserts a `Session`
  row, then sets the `authjs.session-token` cookie. The app's auth code is
  unchanged — `auth()` looks up the session like in production.

Detailed walk-through: [docs/testing.md](./docs/testing.md).

## Deployment topology

```
GitHub (main)
    │
    │ push / merge
    ▼
GitHub Actions (CI: typecheck, lint, vitest, build, playwright)
    │
    ▼
Vercel (auto-deploy main)
    ├─ build:  prisma migrate deploy && next build
    ├─ runtime: Node, no edge
    └─ env:   DATABASE_URL, DIRECT_URL, AUTH_SECRET, AUTH_URL,
              GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
    │
    ▼
Neon Postgres
    ├─ branch: main  (production)
    └─ branch: dev   (local development optional; usually local Docker)
```

`vercel-build` script in `package.json` runs the migration before the Next
build, so deploys are atomic w.r.t. schema changes. Detailed:
[docs/operations.md](./docs/operations.md).

## Capacitor-friendliness

The app must remain packageable as a Capacitor/Android shell later
without architectural rework. The constraints that flow from this:

- No `middleware.ts` — auth is in layouts and route handlers.
- No edge runtime — every handler is Node, every Prisma call works.
- HTTP API at stable paths (`/api/auth/*`, `/api/graphql`) — a future
  mobile shell can point at the same paths against a remote host.
- Auth is cookie-based and can later add a mobile-scheme callback URL to
  the Google Cloud Console without code changes.

If a feature seems to need middleware, edge runtime, or platform-specific
APIs, surface that early — the constraint is real and the alternative is
a rewrite when the mobile build lands.

## Cross-references

- [AGENTS.md](./AGENTS.md) — the rules an agent must follow.
- [WORKFLOW.md](./WORKFLOW.md) — how features get from idea to deploy.
- [docs/](./docs/README.md) — topical deep dives (data model, GraphQL,
  auth, time zones, features, testing, operations).
- `docs/superpowers/specs/` — design docs for the four sub-projects that
  built the app.
- `docs/superpowers/plans/` — implementation task lists for those
  sub-projects.
