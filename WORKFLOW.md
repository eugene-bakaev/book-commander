# WORKFLOW.md

The day-to-day loop: setup, commands, conventions, and recipes for the
common operations (adding a feature, a migration, a GraphQL field, a
test, a deploy).

For the *what* and *why* see [ARCHITECTURE.md](./ARCHITECTURE.md). For
the *rules* see [AGENTS.md](./AGENTS.md).

## Local setup (first time)

```bash
# 1. Get a Google OAuth client (web application) and a Google secret.
#    Console: https://console.cloud.google.com → APIs & Services → Credentials.
#    Authorized redirect URI: http://localhost:3000/api/auth/callback/google

# 2. Copy the env template and fill it in.
cp .env.example .env.local
# Edit GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Generate AUTH_SECRET:
#   openssl rand -base64 32

# 3. Start dev Postgres.
docker compose -f docker-compose.dev.yml up -d

# 4. Install + migrate.
pnpm install            # also runs prisma generate via postinstall
pnpm prisma:migrate     # applies pending migrations to the dev DB

# 5. Run the app.
pnpm dev                # → http://localhost:3000
```

Sign in with Google. You should land on `/dashboard`, see your name in
the avatar menu, and see "<FirstName>'s workspace" in the header.

## Daily commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Next dev server (port 3000) |
| `pnpm typecheck` | `tsc --noEmit` (TypeScript strict) |
| `pnpm lint` | ESLint with Next.js + TS configs |
| `pnpm test` | Vitest; boots the test Postgres via Docker first |
| `pnpm test:watch` | Vitest in watch mode |
| `pnpm e2e` | Playwright; spins up its own `next dev` on 3000 — stop `pnpm dev` first |
| `pnpm e2e:ui` | Playwright UI mode (interactive) |
| `pnpm build` | `next build` |
| `pnpm prisma:migrate` | `prisma migrate dev --name <…>` against `.env.local` |
| `pnpm prisma:generate` | Re-run the client generator |
| `pnpm prisma:deploy` | Apply pending migrations (no diff) — used in CI/Vercel |

The "boot Postgres if needed" step is baked into `pnpm test` and
`pnpm test:watch`. For other commands, ensure
`docker compose -f docker-compose.dev.yml up -d` is running.

## Branching, commits, deploys

- **Trunk-based on `main`.** Feature work happens on a short-lived branch
  off `main`; PRs merge in.
- **Vercel deploys on push to `main`** — every merged PR is in production
  within a couple of minutes.
- **Conventional-commit prefixes** for every commit:
  `feat | fix | chore | docs | test | ci | refactor`. Subject ≤ ~70
  chars. See `git log` for cadence.
- **Commit per task.** When working from a `docs/superpowers/plans/*.md`
  checklist, each unchecked step usually maps to one commit. Small
  commits make review and rollback cheap.
- **Don't squash-merge spec/plan + implementation into one commit.** The
  history is more useful when each step stays separable.

## The spec → plan → implement loop

Major features follow a three-step shape captured in
`docs/superpowers/`:

```
docs/superpowers/specs/<date>-<name>-design.md     # the WHAT and WHY
docs/superpowers/plans/<date>-<name>.md            # the HOW, as a task list
src/...                                            # the implementation
```

For a new feature:

1. **Draft a spec** under `docs/superpowers/specs/`. Use the existing
   specs as templates; cover Context / Goals / Non-Goals / Architecture /
   Data Model / GraphQL / Server Actions / UI / Testing / Definition of
   Done / Open Questions.
2. **Approve the spec** (review with the human). Then write a
   `plans/<date>-<name>.md` task list — small, ordered checkboxes, one
   commit per step.
3. **Execute the plan** task by task, checking off and committing as you
   go.

Small follow-ups (single-PR fixes, bug fixes) skip the spec/plan dance
and go straight to a PR.

## Recipes

### Add a new feature page

Working example: customer detail page (see commit
`feat(customers): add /customers/[id] detail page`).

1. **Lib functions** in `src/lib/<feature>.ts`. Workspace-scoped, take
   `(ctx, args)`, throw `ValidationError | NotFoundError`.
2. **Vitest unit tests** in `tests/lib/<feature>.test.ts`. Cover happy
   path, validation errors, workspace isolation.
3. **GraphQL exposure** in `src/graphql/types/<Type>.ts` (new file or
   extend an existing one). Add the file to `src/graphql/schema.ts` if
   it's new.
4. **GraphQL integration test** in `tests/graphql/<feature>.test.ts` —
   prove the schema serializes the right shape against a real DB.
5. **Server action(s)** in `src/app/(app)/<feature>/actions.ts`. Use the
   `_prev`-first signature, `parseRequired*` helpers,
   `mapKnownErrorToResult`, and `revalidatePath()`.
6. **Page** in `src/app/(app)/<feature>/page.tsx` (server component) +
   client wrapper component(s). Fetch in one round trip via
   `serverGraphQLClient()`.
7. **Playwright spec** in `e2e/<feature>.spec.ts`. One comprehensive
   happy-path test covering create / edit / delete / any conflict path.
8. **Verify locally**: `pnpm typecheck && pnpm lint && pnpm test &&
   pnpm build && pnpm e2e`.
9. **PR + merge**.

### Add a Prisma migration

```bash
# 1. Edit prisma/schema.prisma.
# 2. Generate the migration (this also applies it to the dev DB).
pnpm prisma:migrate    # will prompt for a name; use kebab-case
# 3. Inspect prisma/migrations/<ts>_<name>/migration.sql
# 4. If you added a model with FKs from an existing model, update
#    tests/setup.ts truncation order so children get cleared first.
# 5. pnpm test               # ensure migrations apply cleanly in test DB
# 6. Commit prisma/ + tests/setup.ts changes together.
#    Subject: feat(prisma): <model> table / chore(prisma): <change>
```

CI runs `prisma migrate deploy` against a fresh Postgres on every job.
Vercel runs the same in `vercel-build`. Never edit a migration that's
already been merged — write a new one.

### Add a GraphQL field

For a new field on an existing type (e.g., adding `nextVisit` to
`CustomerStats`):

1. Add the lib calculation if needed (`src/lib/<feature>.ts`).
2. Extend the Pothos type in `src/graphql/types/<Type>.ts`. Use
   `t.field({ type: ..., resolve })` rather than `t.expose*` if the
   value comes from a function.
3. Update consumer queries (the `/* GraphQL */` template strings inside
   `page.tsx` files) and the TypeScript result types alongside them.
4. Test: extend the relevant `tests/graphql/<feature>.test.ts`.

For a new top-level query: same as above plus `builder.queryField("…")`
in the type module, and (if it's a new top-level type) a new file under
`types/` and a new import in `src/graphql/schema.ts`.

### Add a server action

In `src/app/(app)/<feature>/actions.ts`:

```ts
export async function newXAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = parseRequiredString(formData.get("id"), "Id");
    /* … */
    await myLibFn(await getActionContext(), { /* … */ });
    revalidatePath("/x");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}
```

Wire it into the relevant page (server component) and pass it as a prop
into the client wrapper. The wrapper drives it with `useActionState`.

### Add a dialog

Copy the shape of `src/components/CustomerDialog.tsx` or
`BookingDialog.tsx`:

- Client component, `"use client"`.
- `useActionState(action, null)` for state.
- `<Dialog>` from `src/components/ui/dialog.tsx`.
- `key={editing?.id ?? "new"}` so the form fully resets between rows.
- `<DialogClose render={<Button variant="outline">Cancel</Button>} />`.
- `noValidate` on the form.
- Inline error rendering when `state?.ok === false`.

### Run a single test

```bash
# Vitest
pnpm test tests/lib/bookings.test.ts
pnpm test -- -t "createBooking"

# Playwright
pnpm e2e e2e/calendar.spec.ts
pnpm e2e --grep "create a booking"
```

### Reset the local dev DB

```bash
docker compose -f docker-compose.dev.yml down -v   # drops the volume
docker compose -f docker-compose.dev.yml up -d
pnpm prisma:migrate
```

The test DB is in tmpfs and resets on its own when the container
restarts.

## Verifying before pushing

The CI checklist (run locally to avoid red builds):

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm e2e
```

All five must exit 0. The PR will be blocked otherwise — CI runs the
exact same set.

## Deploys

`main` is wired to Vercel via the GitHub integration. Push or merge to
`main` ⇒ Vercel runs `prisma migrate deploy && next build` ⇒ deploys.

Required environment variables in the Vercel dashboard:

| Var | Source |
|---|---|
| `DATABASE_URL` | Neon pooled URL (main branch) |
| `DIRECT_URL` | Neon direct URL (main branch) |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `AUTH_URL` | The Vercel production URL |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console |

Production redirect URI in Google Cloud:
`https://<your-vercel-host>/api/auth/callback/google`.

### When a deploy fails

1. **Migration failure** — check the Vercel build log; the migration ran
   before `next build`. If a migration is broken, write a follow-up
   migration to fix it; don't try to roll back a deployed migration.
2. **Build failure** — usually a TypeScript or eslint error that the
   local CI checklist would have caught. Fix and push.
3. **Runtime 500 on first request after deploy** — usually a missing env
   var or a wrong `AUTH_URL`. Vercel logs surface the cause.

## Working with subagents (`docs/superpowers/`)

Existing plan/spec files reference the **superpowers** workflow:
plans are written so an agent can implement them step by step, ticking
off checkboxes and committing per task. When you write a new plan, keep
the same shape — small, verifiable steps with explicit commit messages
— so an agent can pick it up.

Cross-references:

- [AGENTS.md](./AGENTS.md) — what to do (and not do) when writing code.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — the system shape.
- [docs/](./docs/README.md) — topical deep dives.
