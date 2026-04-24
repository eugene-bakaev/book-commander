# Foundation + Auth — Design

**Sub-project:** #1 of 4 (Foundation + Auth → Procedures → Customers → Calendar+Bookings)
**Date:** 2026-04-24
**Status:** Approved

## Context

Book Commander is a mobile-first web app for a beauty master to manage their own bookings, customers, and procedures. MVP targets a single master but the data model must accommodate future multi-master / multi-workspace modes without migrating existing rows.

This sub-project lays the foundation: project scaffolding, data layer, auth, app shell, CI, and deploy. It produces a running, signed-in app with three empty feature tabs. Features themselves land in sub-projects #2–#4.

## Goals

1. Working Next.js app deployed to Vercel, backed by Neon Postgres.
2. Google sign-in (open sign-up); each signed-in user owns an isolated workspace.
3. Data model that extends to multi-master / multi-workspace without breaking changes.
4. GraphQL API endpoint exercised end-to-end on day one (`me` query wired into the header).
5. Mobile-first app shell with three tab stubs (Calendar, Customers, Procedures).
6. Test scaffolding (Vitest + Playwright) and green CI on GitHub Actions.
7. Architecture compatible with later Capacitor-based Android packaging.

## Non-Goals

- Capacitor / Android build (later sub-project).
- Feature functionality for Calendar, Customers, Procedures (later sub-projects).
- Sentry / observability (defer until real traffic).
- Billing, teams, invitations, resource views (not in MVP).
- PWA install polish beyond what Next.js gives for free.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | Next.js (App Router), React, TypeScript (strict) | Mobile-first |
| Styling | Tailwind CSS | |
| UI | shadcn/ui + Radix | Components copied into repo |
| API | GraphQL via GraphQL Yoga, schema via Pothos | Single `/api/graphql` endpoint |
| ORM | Prisma Client | Generated into `node_modules/@prisma/client` |
| DB | Neon Postgres | Pooled + direct URLs |
| Auth | Auth.js v5 (NextAuth) with Google provider + Prisma adapter | Database sessions |
| Tests | Vitest (unit), Playwright (E2E) | |
| CI | GitHub Actions | Hermetic Postgres via docker-compose |
| Hosting | Vercel (app) + Neon (db) | Free tiers |
| Package manager | pnpm | |
| Remote | `git@github.com:eugene-bakaev/book-commander.git` | |

### Capacitor-Friendliness Constraint

The app must stay packageable as a Capacitor/Android app later without architectural changes. Rules:

- No Next.js middleware; all auth/authorization happens in server components or API handlers.
- No edge-runtime-only features; all handlers run on the Node runtime.
- API talks to the frontend over plain HTTP at stable paths.
- Auth redirect URIs kept on a list that can later include a mobile-scheme callback.

## Repo Shape

Single Next.js app, no monorepo.

```
/prisma/
  schema.prisma
  migrations/
/src/
  app/
    (auth)/sign-in/page.tsx
    (app)/layout.tsx            # AppShell wrapper
    (app)/calendar/page.tsx     # stub
    (app)/customers/page.tsx    # stub
    (app)/procedures/page.tsx   # stub
    api/auth/[...nextauth]/route.ts
    api/graphql/route.ts
    page.tsx                     # "/" redirects based on session
  components/
    ui/                          # shadcn components
    AppShell.tsx
    BottomTabBar.tsx
    SideNav.tsx
    SignInButton.tsx
  graphql/
    builder.ts                   # Pothos builder
    schema.ts                    # assembles schema
    types/User.ts
    types/Workspace.ts
    context.ts                   # GraphQL context factory
  lib/
    auth.ts                      # Auth.js config + events.createUser
    prisma.ts                    # Prisma client singleton
    workspace.ts                 # provisionDefaultWorkspace()
/tests/                          # Vitest unit tests
/e2e/                            # Playwright E2E
/.github/workflows/ci.yml
/docker-compose.test.yml
```

## Data Model (Foundation Slice)

Only the tables needed for sub-project #1. Business entities (`Customer`, `Procedure`, `Booking`) land in later sub-projects and each carries `workspaceId`.

```prisma
model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  name               String?
  image              String?
  createdAt          DateTime @default(now())
  defaultWorkspaceId String?
  defaultWorkspace   Workspace? @relation("DefaultWorkspace", fields: [defaultWorkspaceId], references: [id])
  memberships        WorkspaceMembership[]
  accounts           Account[]
  sessions           Session[]
}

model Workspace {
  id          String   @id @default(cuid())
  name        String
  createdAt   DateTime @default(now())
  memberships WorkspaceMembership[]
  defaultFor  User[]   @relation("DefaultWorkspace")
}

enum WorkspaceRole {
  OWNER
}

model WorkspaceMembership {
  id          String        @id @default(cuid())
  userId      String
  workspaceId String
  role        WorkspaceRole @default(OWNER)
  createdAt   DateTime      @default(now())
  user        User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  workspace   Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  @@unique([userId, workspaceId])
}

// Auth.js adapter tables — schema per @auth/prisma-adapter docs
model Account { /* standard */ }
model Session { /* standard */ }
model VerificationToken { /* standard */ }
```

### Design Choices

- **Membership table from day one.** Relationship is many-to-many even while each user has exactly one workspace today. Adding "multiple masters in one salon" or "one master in multiple workspaces" later is an additive change — no row migration on existing data.
- **`defaultWorkspaceId` on User.** Primes the current-workspace context without a second query. Nullable to tolerate the brief window before the membership-creation transaction completes.
- **`role` enum with a single value now.** Expanding to `ADMIN`, `STAFF`, `VIEWER` later is a Prisma enum migration and does not touch existing rows.
- **All future business entities reference `workspaceId`.** Every GraphQL resolver scopes queries/mutations to `ctx.workspaceId`. Row-level isolation is enforced in application code, not via Postgres RLS (simpler for now; RLS can be added later if needed).

## Auth Flow

### Sign-in
1. Unauthenticated visit to any protected route → redirect to `/sign-in`.
2. `/sign-in` renders a single "Continue with Google" button.
3. Click → Auth.js initiates Google OAuth → callback to `/api/auth/callback/google`.
4. Auth.js (Prisma adapter) creates or updates the `User` and `Account` records.
5. On first-ever sign-in, `events.createUser` fires the `provisionDefaultWorkspace(userId)` helper, which in a single Prisma transaction creates a `Workspace` named `"<FirstName>'s workspace"` (fallback: `"My workspace"`), creates a `WorkspaceMembership` with role `OWNER`, and updates `User.defaultWorkspaceId`.
6. Auth.js creates a DB-backed session and sets the session cookie (HTTP-only, Secure in prod, SameSite=Lax).
7. Redirect to `/` → which redirects to `/calendar`.

### Session Strategy
**Database sessions**, not JWT. Reasons: trivial revocation, smaller cookies, straightforward Prisma adapter integration, avoids JWT rotation complexity. Trade-off is one DB read per request — acceptable at this scale.

### Authorization
- **Server components:** call `auth()`; if no session, `redirect('/sign-in')`.
- **GraphQL handler (`/api/graphql`):** wraps Yoga. If no session, return HTTP 401. Otherwise attach `{ userId, workspaceId, prisma }` to context. `workspaceId` is derived from `User.defaultWorkspaceId`; if missing (shouldn't happen but defensive), re-run `provisionDefaultWorkspace`.
- **No Next.js middleware.** Keeps everything explicit and Capacitor-friendly.

### Sign-out
POST to `/api/auth/signout` → Auth.js deletes session row, clears cookie, redirects to `/sign-in`.

### Environment Variables
| Var | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection (for app runtime) |
| `DIRECT_URL` | Neon direct connection (for Prisma migrations) |
| `AUTH_SECRET` | Auth.js signing secret |
| `GOOGLE_CLIENT_ID` | Google OAuth |
| `GOOGLE_CLIENT_SECRET` | Google OAuth |
| `AUTH_URL` | Base URL (e.g., `https://book-commander.vercel.app`) |

## App Shell & Routes

### Layout
- **Mobile (< md):** thin top header with workspace name + avatar menu; fixed bottom tab bar with three tabs.
- **Desktop (≥ md):** top header unchanged; bottom tab bar hidden; left sidebar shows the same three destinations.
- Implemented as a single `AppShell` server component that renders `BottomTabBar` + `SideNav` with responsive Tailwind classes.

### Routes

| Path | Access | Purpose |
|---|---|---|
| `/` | public | Redirects to `/calendar` if signed in, else `/sign-in` |
| `/sign-in` | public | Google sign-in button |
| `/calendar` | protected | Stub page — "Calendar coming soon" |
| `/customers` | protected | Stub page — "Customers coming soon" |
| `/procedures` | protected | Stub page — "Procedures coming soon" |
| `/api/auth/[...nextauth]` | — | Auth.js handler |
| `/api/graphql` | protected (401 else) | GraphQL Yoga handler |

Each stub page is wrapped by `AppShell` and marks its tab as active, so the shell is fully exercised end-to-end even though feature content is empty.

### GraphQL (Foundation Slice)

Minimal schema to prove the Yoga + Pothos + Prisma + Auth.js pipeline works:

```graphql
type Query {
  me: User!
  currentWorkspace: Workspace!
}

type User {
  id: ID!
  email: String!
  name: String
  image: String
}

type Workspace {
  id: ID!
  name: String!
}
```

Frontend fetches `me` on app load. Header displays avatar (from `image`) and workspace name. This proves the whole stack works on day one.

Client: plain `fetch` to `/api/graphql` (no Apollo Client yet; introduce one only when features need caching — likely in sub-project #4).

## Testing

Scaffolded now, grown by feature sub-projects.

### Vitest (unit / integration)
- `provisionDefaultWorkspace`: happy-path transaction creates workspace + membership + sets default.
- `provisionDefaultWorkspace`: idempotent — running twice for the same user does not create a second workspace.
- GraphQL context factory: throws / returns 401 without a session.
- GraphQL `me` and `currentWorkspace` resolvers against a test DB.

### Playwright (E2E)
- Single foundation smoke: stubbed OAuth (via an `@auth/core` `Credentials` provider registered only when `NODE_ENV === 'test'`) → user lands on `/calendar` → workspace name visible in header → sign-out returns to `/sign-in`.

Coverage goals are intentionally modest. Tests exist to lock down auth, workspace isolation, and the core plumbing — not to hit a percentage.

## CI & Deploy

### GitHub Actions (`.github/workflows/ci.yml`)
Triggered on PRs and pushes to `main`.

1. Checkout, set up Node, set up pnpm with cache.
2. Start hermetic Postgres via `docker-compose.test.yml`.
3. `pnpm install --frozen-lockfile`.
4. `pnpm prisma migrate deploy` against the test DB.
5. `pnpm typecheck`, `pnpm lint`, `pnpm test` (Vitest).
6. `pnpm build` (Next.js).
7. `pnpm e2e` (Playwright).

### Vercel
- Connected to `main` via GitHub integration; merges auto-deploy.
- `vercel-build` runs `prisma migrate deploy && next build` so prod migrations apply on each release.
- Env vars set once in the Vercel dashboard.
- Google OAuth console has redirect URIs registered for `http://localhost:3000/api/auth/callback/google` and the Vercel prod URL's equivalent.

### Neon
- Two branches: `main` (prod, used by Vercel) and `dev` (local development).
- `DATABASE_URL` uses the pooled connection string; `DIRECT_URL` uses the direct one for migrations.

## Definition of Done (Sub-project #1)

1. `main` is deployed to Vercel and the URL is reachable.
2. Visiting the URL signed out shows `/sign-in`; clicking "Continue with Google" completes OAuth and lands the user on `/calendar`.
3. Neon contains one row each in `User`, `Workspace`, and `WorkspaceMembership` after first sign-in.
4. The header shows the user's avatar and their workspace name, fetched via the GraphQL `me` query.
5. All three tab stubs render correctly and the active tab is highlighted.
6. Sign-out returns to `/sign-in` and invalidates the session.
7. GitHub Actions CI is green on `main`.
8. Playwright smoke test passes locally and in CI.

## Open Questions / Future Work

- Apollo Client (or urql / TanStack Query + graphql-request) gets introduced in sub-project #4 when caching/optimistic updates start to matter.
- Sentry or similar error tracking added when first real user hits the deployed app.
- Capacitor scaffolding added when we're ready to publish an Android build.
- PWA manifest + offline shell added alongside Capacitor work.
- Row-level security in Postgres revisited if we ever share a DB across untrusted tenants.
