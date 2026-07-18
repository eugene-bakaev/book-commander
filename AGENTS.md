<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

---

## Read this before you write code

This file is the entry-point briefing for any agent (or human) opening the
repo. It's terse on purpose; deeper material lives in
[ARCHITECTURE.md](./ARCHITECTURE.md), [WORKFLOW.md](./WORKFLOW.md), and
[docs/](./docs/README.md).

### Recurring footguns from training-data muscle memory

- **`searchParams` and `params` are `Promise`s** in Server Components — you
  must `await` them. Pattern in `src/app/(app)/calendar/page.tsx`.
- **`cookies()` and `headers()` are async** — `await cookies()` /
  `await headers()`.
- **No `middleware.ts`.** Auth is enforced inside server components and
  layouts (see Capacitor-friendliness below).
- **No Turbopack flag** in scripts; `pnpm dev` uses the default.
- Always check `node_modules/next/package.json` for the actual installed
  version, and skim `node_modules/next/dist/docs/` for the API you're using.

## What this app is

Mobile-first booking app for a single beauty master to manage their own
**bookings**, **customers**, and **procedures**. Each signed-in user gets
exactly one `Workspace`; multi-master is supported by the schema but not by
the UI today.

Stack: Next.js 16, React 19, TypeScript strict, Tailwind 4, shadcn/ui +
Base UI, GraphQL Yoga + Pothos, Prisma + Postgres (Neon prod, Docker local),
Auth.js v5 beta + Google OAuth, Vitest, Playwright. Hosted on Vercel.

## Code map

```
src/
  app/
    (auth)/sign-in/         # public sign-in page
    (app)/                  # all authenticated routes; layout enforces auth
      layout.tsx              # auth guard + AppShell + Me query
      dashboard/              # landing page (stats + upcoming)
      calendar/               # day timeline + booking dialog
      customers/              # list + [id] detail page
      procedures/             # CRUD list
    api/
      auth/[...nextauth]/    # Auth.js handlers
      graphql/                # GraphQL Yoga endpoint
    layout.tsx, page.tsx     # root shell + "/" redirect
  components/                 # presentational + dialog components
    ui/                       # shadcn primitives (owned by repo, edit freely)
  graphql/
    builder.ts                # Pothos schema builder + DateTime scalar
    schema.ts                 # imports type modules then toSchema()
    context.ts                # buildContext(session) → { userId, workspaceId, prisma }
    types/{User,Workspace,Procedure,Customer,Booking}.ts
  lib/
    prisma.ts                 # Prisma client singleton
    auth.ts                   # Auth.js configuration
    workspace.ts              # provisionDefaultWorkspace (idempotent)
    graphql-client.ts         # serverGraphQLClient() — host-aware
    server-actions.ts         # getActionContext, mapKnownErrorToResult, parsers
    errors.ts                 # ValidationError, NotFoundError
    calendar-tz.ts            # dayWindowInTz, fallbackTz
    bookings.ts customers.ts procedures.ts  # business logic per feature
prisma/
  schema.prisma               # source of truth for the data model
  migrations/                 # checked in; never hand-edit
tests/                        # Vitest (unit + GraphQL integration)
e2e/                          # Playwright; signs in by inserting a Session row
docs/                         # this repo's project docs
docs/superpowers/             # specs/ and plans/ for feature sub-projects
```

## Architectural rules

These are not suggestions — the codebase enforces them and tests assume
them. Violating one will produce a working PR that quietly degrades the
shape of the project.

### 1. Single read path: GraphQL. Single write path: server actions.

- **Reads** from server components go through `serverGraphQLClient()` →
  `/api/graphql`. The same GraphQL endpoint is the only API any external
  client (or future mobile app) talks to.
- **Writes** go through Next.js server actions in
  `src/app/(app)/<feature>/actions.ts`. They return either
  `{ ok: true, ... }` or `{ ok: false, error }` and call
  `revalidatePath()` on success.
- There are **no GraphQL mutations**. Don't add them.

### 2. Business logic lives in `src/lib/<feature>.ts`.

Server actions parse `FormData` and call lib functions; GraphQL resolvers
call lib functions; Vitest tests call lib functions directly. Each lib
function takes `(ctx: GraphQLContext, args)` so it inherits workspace
scoping for free. **UI components never import Prisma.**

### 3. Workspace isolation is enforced in application code.

Every Prisma query in `src/lib/*.ts` includes `workspaceId: ctx.workspaceId`.
Cross-workspace IDs return `null` / throw `NotFoundError`. There is no
Postgres RLS — the discipline is in the lib functions, and tests cover it.

### 4. Validation throws `ValidationError`. Missing rows throw `NotFoundError`.

Both live in `src/lib/errors.ts`. `mapKnownErrorToResult` in
`src/lib/server-actions.ts` turns them into the action's
`{ ok: false, error }` shape. Anything else re-throws and bubbles up to the
Next error boundary.

### 5. Server components fetch; client components own state.

Pages are server components that fetch all data in **one** GraphQL round
trip and pass it into a client wrapper (`CalendarClient`, `CustomersList`,
…). Dialogs are client components driven by `useActionState` against the
server action.

### 6. Capacitor-friendliness constraints.

The app must remain packageable as a Capacitor/Android shell later. So:

- **No Next.js middleware.** All auth checks happen in server components,
  layouts, or route handlers.
- **No edge-runtime-only features.** Everything runs on the Node runtime.
- **Stable HTTP paths**, no host-coupled logic baked into URLs.

If you're tempted to add `middleware.ts`, stop and re-route the check into
a layout's `auth()` call instead.

## Conventions

### Server actions

```ts
"use server";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function createXAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    /* parse via parseRequiredString/Int/Date helpers */
    await createX(await getActionContext(), { /* … */ });
    revalidatePath("/x");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}
```

`_prev` (the previous action state) is the first arg so the action is
compatible with `useActionState`. Use the parser helpers in
`src/lib/server-actions.ts` — they throw `ValidationError` on missing /
invalid input which `mapKnownErrorToResult` knows how to convert.

### GraphQL types (Pothos)

One file per type in `src/graphql/types/`. Register with the `builder`
imported from `../builder`, then add the file to `src/graphql/schema.ts`'s
import list. Resolvers are thin — they call lib functions and return
whatever shape the type expects.

`Decimal` from `@prisma/client/runtime/library` is exposed as
`t.float({ resolve: (p) => p.price?.toNumber() ?? null })`. Never expose
`Decimal` directly.

### Dialogs

The proven pattern (used by Procedures, Customers, Bookings):

- Driven by `useActionState(action, null)` from `react`.
- `<Dialog>` from `src/components/ui/dialog.tsx` (Base UI underneath).
- `key={editing?.id ?? "new"}` to fully reset form state when the row
  changes.
- `<DialogClose render={<Button variant="outline">Cancel</Button>} />`
  because Base UI requires the trigger pattern.
- `noValidate` on the form (server action enforces validation; we don't
  want native bubbles).
- Inline error rendering when `state?.ok === false`.

### Time zones

Bookings are stored as UTC `timestamptz`. The calendar resolves "today" in
the user's IANA zone via a `tz` cookie set by the client on first load
(`document.cookie = "tz=" + Intl.DateTimeFormat().resolvedOptions().timeZone`).
`src/lib/calendar-tz.ts#dayWindowInTz` converts `YYYY-MM-DD` + zone into a
`[from, to)` UTC window. Don't hand-roll TZ math — use that helper.

### Migrations

```bash
pnpm prisma:migrate     # creates a migration against the dev DB
```

Commit the generated `prisma/migrations/<ts>_<name>/` directory. Never
edit an applied migration. CI and Vercel run `prisma migrate deploy`.

When you add a model with FKs from existing models, **update
`tests/setup.ts`'s truncation order** so children are deleted before
parents — Postgres won't let you delete a row something else points at.

## Testing

- `pnpm test` — Vitest, single-fork; truncates the DB in `beforeEach`.
- `pnpm e2e` — Playwright on the test DB; mints a Session row + cookie to
  bypass Google OAuth (see `e2e/fixtures.ts#signInAs`).
- `pnpm typecheck`, `pnpm lint`, `pnpm build` — must all exit 0 before you
  push.

For new lib functions, write Vitest tests against the real Postgres test
DB — **not mocks**. The DB catches schema drift and FK violations that
mocks cheerfully ignore.

For new pages, prefer one focused Playwright spec covering the happy path
(create / edit / delete) over a swarm of small specs. See existing
`e2e/*.spec.ts` for the shape.

More detail in [docs/testing.md](./docs/testing.md).

## Production gotchas (memory)

These are baked into the current code but easy to regress:

- **Auth.js v5 beta + Vercel:** `trustHost: true` is required (see
  `src/lib/auth.ts`), and sign-in is invoked from a client `signIn("google")`
  call. Don't "modernize" this — the v5-beta surface is fragile.
- **CI pnpm version:** `.github/workflows/ci.yml` uses `pnpm/action-setup`
  *without* a `version:` field so it picks up `packageManager` from
  `package.json`. Don't hardcode a pnpm version in the workflow — when
  local pnpm bumps, CI will silently skew otherwise.

## Working in this repo

- **Specs and plans live in `docs/superpowers/`.** Major features start as
  a `specs/<date>-<name>-design.md` document, get an accompanying
  `plans/<date>-<name>.md` task list, then get implemented. New work should
  follow the same shape — see `WORKFLOW.md` for the loop.
- **Commit per task**, small messages, conventional-commit style:
  `feat: …`, `fix: …`, `test: …`, `chore: …`, `docs: …`, `ci: …`,
  `refactor: …`. Read recent `git log` to match the cadence.
- **Branch-based development:** `main` is the only long-lived branch. All changes must be done on dedicated feature branches (e.g., `feat/<name>` or `fix/<name>`). Committing or pushing directly to `main` is strictly prohibited. Always create a Pull Request to merge feature branches into `main`.
- **Comments only when the *why* is non-obvious.** This codebase favors
  named identifiers over commentary; the existing comments are a good bar.

## When in doubt

1. Is there a spec under `docs/superpowers/specs/`? Read it first.
2. Is the question Next.js-version-sensitive? Read
   `node_modules/next/dist/docs/`.
3. Is it about *how* to ship a feature in this repo? See
   [WORKFLOW.md](./WORKFLOW.md).
4. Is it about *where* something lives or why? See
   [ARCHITECTURE.md](./ARCHITECTURE.md) and [docs/](./docs/README.md).
