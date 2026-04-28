# Authentication

Auth.js v5 (next-auth@5.0.0-beta.x) with the Google provider, the Prisma
adapter, and **database-backed sessions**.

## Setup

### Provider

Google OAuth client (web application). Authorized redirect URIs:

- `http://localhost:3000/api/auth/callback/google` (dev)
- `https://<your-vercel-host>/api/auth/callback/google` (prod)

Credentials live in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` env
vars (Vercel dashboard in prod, `.env.local` locally).

### Adapter

`@auth/prisma-adapter` against our Prisma client. The schema includes
the standard `Account`, `Session`, `VerificationToken` tables —
unchanged from the adapter's shape.

### Configuration

Single source of truth in `src/lib/auth.ts`:

```ts
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  events: {
    async createUser({ user }) {
      if (!user.id) return;
      await provisionDefaultWorkspace(user.id);
    },
  },
  pages: { signIn: "/sign-in" },
});
```

The route handler at `src/app/api/auth/[...nextauth]/route.ts` is a
two-line re-export:

```ts
import { handlers } from "@/lib/auth";
export const { GET, POST } = handlers;
```

## Why database sessions, not JWT

- **Trivial revocation** — delete the row, the user is signed out.
- **Smaller cookies** — only the opaque session token, not a payload.
- **Straight integration with the Prisma adapter** — sessions and users
  live in the same DB.
- **Trade-off:** one DB read per authenticated request. Acceptable at
  this scale; revisit if it ever shows up in a profile.

## Sign-in flow

```
1. Visit /sign-in
   ▼
2. Click "Continue with Google" (client component → signIn("google", { callbackUrl: "/dashboard" }))
   ▼
3. Auth.js redirects to Google OAuth
   ▼
4. Google → /api/auth/callback/google
   ▼
5. Auth.js (Prisma adapter) creates/updates User + Account
   ▼
6. On first sign-in: events.createUser fires
       → provisionDefaultWorkspace(user.id)
         (atomic txn: Workspace + WorkspaceMembership + User.defaultWorkspaceId)
   ▼
7. Auth.js writes a Session row, sets the authjs.session-token cookie
   (HTTP-only, Secure in prod, SameSite=Lax)
   ▼
8. Redirect to /dashboard
```

## Authorization

There is **no Next.js middleware**. Three places check the session:

### Server components / layouts

`src/app/(app)/layout.tsx` calls `auth()` and `redirect("/sign-in")` if
there's no session. Every authenticated route is in the `(app)/` group,
so this layout is the single guard for pages.

```ts
const session = await auth();
if (!session?.user?.id) redirect("/sign-in");
```

### Server actions

`src/lib/server-actions.ts#getActionContext()` does the same plus
context building:

```ts
export async function getActionContext(): Promise<GraphQLContext> {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}
```

### GraphQL handler

`src/app/api/graphql/route.ts` calls `auth()`, then `buildContext()`. If
the latter throws `UnauthenticatedError`, the handler returns HTTP 401
without invoking Yoga.

## Workspace provisioning

`src/lib/workspace.ts#provisionDefaultWorkspace(userId)` is the only
function that creates a Workspace + WorkspaceMembership pair. It's:

- **Atomic** — a single Prisma `$transaction`.
- **Idempotent** — if `defaultWorkspaceId` is set and the user has a
  membership, return early.
- Called from two places: the Auth.js `createUser` event (first
  sign-in) and `buildContext` (defensive self-heal).

The workspace name is `"<FirstName>'s workspace"`, falling back to
`"My workspace"` if the Google name is empty.

## Sign-out

Driven from `AppShell.tsx` via a wrapped server action:

```ts
async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/sign-in" });
}
```

The dropdown's "Sign out" button submits a form `action={signOutAction}`.

## Testing auth

Playwright bypasses Google entirely. `e2e/fixtures.ts#signInAs(email,
name)`:

1. Upserts the User (mirrors what the OAuth callback would do).
2. Inlines the same workspace-provisioning transaction
   (`provisionDefaultWorkspace` logic, copied for environment-coupling
   reasons — the import path differs in the Playwright runtime).
3. Inserts a `Session` row with a fresh random `sessionToken`.
4. Sets the `authjs.session-token` cookie on the browser context.

After `signInAs`, the app behaves exactly as if the user had finished
the OAuth dance — `auth()` finds the session in the DB the same way.

## Production gotchas

These are easy to regress; the code already handles them:

- **`trustHost: true` is required on Vercel.** Without it, Auth.js v5
  beta refuses to honor redirects on the deployed host. Don't remove
  this flag.
- **Sign-in is invoked from a client `signIn("google")` call.** Trying
  to wire Google as a server-action sign-in fails on the v5 beta
  surface.
- **`AUTH_URL` must match the deployed host** (no trailing slash). The
  Google Cloud Console redirect URI must match
  `<AUTH_URL>/api/auth/callback/google` exactly.
- **In CI/E2E**, `AUTH_URL=http://localhost:3001` so the dev server
  spawned by Playwright can complete callbacks. Don't hardcode 3000 in
  test fixtures.

## Cross-references

- `docs/superpowers/specs/2026-04-24-foundation-auth-design.md` — the
  original auth design, including alternate strategies considered.
- [data-model.md](./data-model.md#workspacemembership) — why the
  membership table exists from day one even with single-user workspaces.
- [graphql.md](./graphql.md#context) — how the auth check feeds the
  GraphQL context.
