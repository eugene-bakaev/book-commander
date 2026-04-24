# Foundation + Auth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship sub-project #1 of Book Commander — a signed-in, mobile-first Next.js app deployed to Vercel with Neon Postgres, Google OAuth, a GraphQL endpoint exercised end-to-end, and three stubbed feature tabs — so sub-projects #2–#4 can build features on top.

**Architecture:** Single Next.js (App Router) app, pnpm, TypeScript strict. Prisma owns the DB schema (Neon Postgres); Auth.js v5 handles Google sign-in with database-backed sessions via the Prisma adapter; a first-sign-in hook auto-provisions a Workspace + Membership per user. GraphQL Yoga runs in a single `/api/graphql` route with Pothos-built schema. shadcn/ui provides primitives; app shell responsively swaps between a bottom tab bar (mobile) and a side nav (desktop). Vitest covers unit/integration logic; Playwright covers an end-to-end smoke test; GitHub Actions CI runs both against a hermetic docker-compose Postgres.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript (strict), pnpm, Tailwind CSS, shadcn/ui, Prisma, Neon Postgres, Auth.js v5, GraphQL Yoga, Pothos, graphql-request, Vitest, Playwright, GitHub Actions, Vercel.

**Spec:** `docs/superpowers/specs/2026-04-24-foundation-auth-design.md`

---

## Context for the implementer

- The repo already exists at `/Users/eugenebakaev/Development/book-commander`, initialized on branch `main`, remote `origin` pointing to `git@github.com:eugene-bakaev/book-commander.git`. The only committed files are `requirements.md` and the design spec under `docs/superpowers/specs/`.
- Assume **you have nothing else**: no `package.json`, no `node_modules`, no `src/`. You will scaffold the app from scratch.
- `pnpm` is the package manager. If it is not on the machine: `npm i -g pnpm` (or use the version from the host's `corepack`).
- Local Postgres during development comes from a `docker-compose.dev.yml`. A second `docker-compose.test.yml` provides a hermetic DB for CI and for running Playwright. You do NOT need Neon to complete any task in this plan — Neon only appears at deploy time (Task 25).
- **Commit after every task.** Small commits make review and rollback cheap. Message format: `<type>: <short summary>` where type ∈ {feat, chore, test, docs, ci, fix, refactor}.
- **Work from the repo root.** All paths in this plan are relative to `/Users/eugenebakaev/Development/book-commander`.
- If a command prompts interactively (shadcn, create-next-app), accept or answer exactly the values shown in this plan; do not improvise.

---

## File Structure (target state after all tasks)

```
book-commander/
├── .github/
│   └── workflows/
│       └── ci.yml
├── docker-compose.dev.yml
├── docker-compose.test.yml
├── docs/
│   └── superpowers/
│       ├── specs/2026-04-24-foundation-auth-design.md
│       └── plans/2026-04-24-foundation-auth.md
├── e2e/
│   ├── fixtures.ts
│   └── smoke.spec.ts
├── playwright.config.ts
├── prisma/
│   ├── migrations/
│   └── schema.prisma
├── public/
├── requirements.md
├── src/
│   ├── app/
│   │   ├── (auth)/sign-in/page.tsx
│   │   ├── (app)/
│   │   │   ├── layout.tsx
│   │   │   ├── calendar/page.tsx
│   │   │   ├── customers/page.tsx
│   │   │   └── procedures/page.tsx
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   └── graphql/route.ts
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── globals.css
│   ├── components/
│   │   ├── ui/              # shadcn-owned
│   │   ├── AppShell.tsx
│   │   ├── BottomTabBar.tsx
│   │   ├── SideNav.tsx
│   │   └── SignInButton.tsx
│   ├── graphql/
│   │   ├── builder.ts
│   │   ├── context.ts
│   │   ├── schema.ts
│   │   └── types/
│   │       ├── User.ts
│   │       └── Workspace.ts
│   └── lib/
│       ├── auth.ts
│       ├── prisma.ts
│       └── workspace.ts
├── tests/
│   ├── graphql/
│   │   └── resolvers.test.ts
│   ├── lib/
│   │   └── workspace.test.ts
│   └── setup.ts
├── .env.example
├── .env.local              # gitignored
├── .gitignore
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── pnpm-lock.yaml
├── postcss.config.mjs
├── README.md
├── tsconfig.json
├── vitest.config.ts
└── vercel-build (defined as a package.json script)
```

**Boundaries:**
- `src/lib/workspace.ts` owns workspace provisioning logic. No other file creates Workspaces or Memberships.
- `src/lib/auth.ts` owns Auth.js configuration. Only the auth API route re-exports its handler.
- `src/lib/prisma.ts` owns the Prisma Client singleton. Nothing else instantiates PrismaClient.
- `src/graphql/` owns the GraphQL schema. The Yoga handler is the only consumer.
- Business logic is not inside React components.

---

## Tasks

### Task 1: Scaffold the Next.js app

Creates `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `postcss.config.mjs`, `eslint.config.mjs`, Tailwind wiring, a base `.gitignore`, and installs `node_modules` with pnpm. We scaffold into a throwaway subdirectory then move files into the repo root to preserve the existing `requirements.md` and `docs/`.

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `postcss.config.mjs`, `eslint.config.mjs`, `.gitignore`, `public/*`

- [ ] **Step 1.1: Scaffold via `create-next-app` into a temp dir**

```bash
pnpm create next-app@latest _tmp_scaffold \
  --ts \
  --tailwind \
  --eslint \
  --app \
  --src-dir \
  --import-alias "@/*" \
  --use-pnpm \
  --no-turbopack
```

Expected: a new directory `_tmp_scaffold/` with a full Next.js 15 project inside.

- [ ] **Step 1.2: Move scaffold contents into repo root**

```bash
shopt -s dotglob
mv _tmp_scaffold/* .
shopt -u dotglob
rm -rf _tmp_scaffold
```

Expected: `package.json`, `tsconfig.json`, `src/`, `public/`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `.gitignore` now exist at the repo root. `requirements.md` and `docs/` are untouched.

- [ ] **Step 1.3: Rename the project in `package.json`**

Edit `package.json` top fields to:

```json
{
  "name": "book-commander",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "typecheck": "tsc --noEmit"
  }
}
```

Leave `dependencies` and `devDependencies` as scaffolded.

- [ ] **Step 1.4: Enable TypeScript strict mode**

Open `tsconfig.json` and ensure under `compilerOptions`:

```json
{
  "strict": true,
  "noUncheckedIndexedAccess": true,
  "noImplicitOverride": true
}
```

Keep everything else from the scaffold.

- [ ] **Step 1.5: Append project-specific ignores to `.gitignore`**

Append to `.gitignore`:

```
# Project
.env.local
.env*.local
/playwright-report
/playwright/.cache
/test-results
/coverage
```

- [ ] **Step 1.6: Install dependencies and verify dev server boots**

```bash
pnpm install
pnpm dev
```

Expected: dev server listens on `http://localhost:3000` and the default Next.js welcome page renders. Stop the server with Ctrl-C.

- [ ] **Step 1.7: Verify typecheck and lint pass**

```bash
pnpm typecheck
pnpm lint
```

Expected: both exit 0 with no errors.

- [ ] **Step 1.8: Commit**

```bash
git add -A
git commit -m "feat: scaffold Next.js + TS + Tailwind app"
```

---

### Task 2: Initialize shadcn/ui

Adds shadcn-ui component infrastructure and one sample component (`Button`) to confirm wiring. Components live in `src/components/ui/` and are owned by this repo.

**Files:**
- Create: `components.json`, `src/components/ui/button.tsx`, `src/lib/utils.ts`
- Modify: `src/app/globals.css` (shadcn appends theme tokens)

- [ ] **Step 2.1: Run shadcn init**

```bash
pnpm dlx shadcn@latest init
```

When prompted, answer:
- Which style: **New York**
- Base color: **Neutral**
- CSS variables: **Yes**

Expected: `components.json` created, `src/lib/utils.ts` created, `src/app/globals.css` updated with CSS variable theme.

- [ ] **Step 2.2: Add the Button component**

```bash
pnpm dlx shadcn@latest add button
```

Expected: `src/components/ui/button.tsx` is created.

- [ ] **Step 2.3: Verify typecheck still passes**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 2.4: Commit**

```bash
git add -A
git commit -m "feat: initialize shadcn/ui with Button"
```

---

### Task 3: Local Postgres via docker-compose

Two separate compose files: one for day-to-day dev (`docker-compose.dev.yml`, port 5432, persistent volume) and one for tests/CI (`docker-compose.test.yml`, port 5433, ephemeral).

**Files:**
- Create: `docker-compose.dev.yml`, `docker-compose.test.yml`, `.env.example`, `.env.local`

- [ ] **Step 3.1: Write `docker-compose.dev.yml`**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: bc_postgres_dev
    restart: unless-stopped
    environment:
      POSTGRES_USER: bc
      POSTGRES_PASSWORD: bc
      POSTGRES_DB: book_commander_dev
    ports:
      - "5432:5432"
    volumes:
      - bc_pgdata_dev:/var/lib/postgresql/data

volumes:
  bc_pgdata_dev:
```

- [ ] **Step 3.2: Write `docker-compose.test.yml`**

```yaml
services:
  postgres_test:
    image: postgres:16-alpine
    container_name: bc_postgres_test
    environment:
      POSTGRES_USER: bc
      POSTGRES_PASSWORD: bc
      POSTGRES_DB: book_commander_test
    ports:
      - "5433:5432"
    tmpfs:
      - /var/lib/postgresql/data
```

`tmpfs` keeps the test DB entirely in RAM — it is intentionally thrown away between CI runs.

- [ ] **Step 3.3: Write `.env.example`**

```
# Copy to .env.local and fill in
DATABASE_URL="postgresql://bc:bc@localhost:5432/book_commander_dev"
DIRECT_URL="postgresql://bc:bc@localhost:5432/book_commander_dev"

AUTH_SECRET="change-me-to-32-random-bytes"
AUTH_URL="http://localhost:3000"

GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""

# Only used during vitest/playwright
TEST_DATABASE_URL="postgresql://bc:bc@localhost:5433/book_commander_test"
```

- [ ] **Step 3.4: Write `.env.local`**

Copy `.env.example` to `.env.local` and fill `AUTH_SECRET` with 32 random bytes:

```bash
cp .env.example .env.local
AUTH_SECRET=$(openssl rand -base64 32)
sed -i.bak "s|AUTH_SECRET=\"change-me-to-32-random-bytes\"|AUTH_SECRET=\"${AUTH_SECRET}\"|" .env.local
rm .env.local.bak
```

Leave `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` empty for now; real values land in Task 9.

- [ ] **Step 3.5: Start dev Postgres and confirm it accepts connections**

```bash
docker compose -f docker-compose.dev.yml up -d
docker exec bc_postgres_dev pg_isready -U bc
```

Expected: `accepting connections`.

- [ ] **Step 3.6: Commit**

`.env.local` is already gitignored via the scaffolded `.gitignore`. `.env.example` is committed.

```bash
git add docker-compose.dev.yml docker-compose.test.yml .env.example
git commit -m "chore: add local and test postgres via docker-compose"
```

---

### Task 4: Install Prisma and define the schema

Schema covers User, Workspace, WorkspaceMembership, and the Auth.js adapter tables (Account, Session, VerificationToken).

**Files:**
- Create: `prisma/schema.prisma`
- Modify: `package.json` (adds `prisma:generate`, `prisma:migrate`, `postinstall` scripts)

- [ ] **Step 4.1: Install Prisma**

```bash
pnpm add -D prisma
pnpm add @prisma/client
```

- [ ] **Step 4.2: Initialize Prisma**

```bash
pnpm prisma init --datasource-provider postgresql
```

Expected: `prisma/schema.prisma` created, `.env` written with a placeholder `DATABASE_URL`. Delete that `.env` (we use `.env.local`):

```bash
rm .env
```

- [ ] **Step 4.3: Write the full schema**

Replace the contents of `prisma/schema.prisma` with:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  name               String?
  image              String?
  emailVerified      DateTime?
  createdAt          DateTime @default(now())
  defaultWorkspaceId String?
  defaultWorkspace   Workspace? @relation("DefaultWorkspace", fields: [defaultWorkspaceId], references: [id])

  accounts    Account[]
  sessions    Session[]
  memberships WorkspaceMembership[]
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

// Auth.js adapter tables
model Account {
  id                String  @id @default(cuid())
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String? @db.Text
  access_token      String? @db.Text
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String? @db.Text
  session_state     String?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model VerificationToken {
  identifier String
  token      String   @unique
  expires    DateTime

  @@unique([identifier, token])
}
```

- [ ] **Step 4.4: Add Prisma scripts to `package.json`**

Under `"scripts"`, add:

```json
"prisma:generate": "prisma generate",
"prisma:migrate": "prisma migrate dev",
"prisma:deploy": "prisma migrate deploy",
"postinstall": "prisma generate"
```

- [ ] **Step 4.5: Load env vars from `.env.local` when running Prisma CLI**

Install `dotenv-cli`:

```bash
pnpm add -D dotenv-cli
```

Update the Prisma scripts in `package.json` to load `.env.local`:

```json
"prisma:generate": "dotenv -e .env.local -- prisma generate",
"prisma:migrate": "dotenv -e .env.local -- prisma migrate dev",
"prisma:deploy": "dotenv -e .env.local -- prisma migrate deploy"
```

Leave `postinstall` as plain `prisma generate` — it must work in CI before `.env.local` exists.

- [ ] **Step 4.6: Create the initial migration**

```bash
pnpm prisma:migrate --name init
```

Expected: `prisma/migrations/<timestamp>_init/migration.sql` created. DB `book_commander_dev` now has all tables.

Confirm:

```bash
docker exec bc_postgres_dev psql -U bc -d book_commander_dev -c "\dt"
```

Expected output includes `User`, `Workspace`, `WorkspaceMembership`, `Account`, `Session`, `VerificationToken`.

- [ ] **Step 4.7: Commit**

```bash
git add prisma package.json pnpm-lock.yaml
git commit -m "feat: add prisma schema and initial migration"
```

---

### Task 5: Prisma Client singleton

Prevents hot-reload from opening dozens of connections in dev.

**Files:**
- Create: `src/lib/prisma.ts`

- [ ] **Step 5.1: Write `src/lib/prisma.ts`**

```typescript
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

- [ ] **Step 5.2: Typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 5.3: Commit**

```bash
git add src/lib/prisma.ts
git commit -m "feat: add prisma client singleton"
```

---

### Task 6: Install Vitest and testing infrastructure

**Files:**
- Create: `vitest.config.ts`, `tests/setup.ts`, `.env.test`
- Modify: `package.json` (adds `test`, `test:watch` scripts)

- [ ] **Step 6.1: Install Vitest and deps**

```bash
pnpm add -D vitest @vitest/ui tsx
```

- [ ] **Step 6.2: Create `.env.test`**

```
DATABASE_URL="postgresql://bc:bc@localhost:5433/book_commander_test"
DIRECT_URL="postgresql://bc:bc@localhost:5433/book_commander_test"
AUTH_SECRET="test-secret-not-used-for-real"
AUTH_URL="http://localhost:3000"
NODE_ENV="test"
```

- [ ] **Step 6.3: Write `vitest.config.ts`**

Env vars for tests are loaded via `dotenv-cli` in the npm script (next step), not inside this config. Keeps the config boring.

```typescript
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

Single fork is deliberate: tests share one DB and must not race.

- [ ] **Step 6.4: Write `tests/setup.ts`**

```typescript
import { execSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";

beforeAll(() => {
  execSync("pnpm dotenv -e .env.test -- prisma migrate deploy", { stdio: "inherit" });
});

beforeEach(async () => {
  await prisma.$transaction([
    prisma.session.deleteMany(),
    prisma.account.deleteMany(),
    prisma.workspaceMembership.deleteMany(),
    prisma.user.deleteMany(),
    prisma.workspace.deleteMany(),
    prisma.verificationToken.deleteMany(),
  ]);
});

afterAll(async () => {
  await prisma.$disconnect();
});
```

- [ ] **Step 6.5: Add test scripts to `package.json`**

```json
"test": "docker compose -f docker-compose.test.yml up -d && dotenv -e .env.test -- vitest run",
"test:watch": "docker compose -f docker-compose.test.yml up -d && dotenv -e .env.test -- vitest",
"test:ci": "dotenv -e .env.test -- vitest run"
```

- [ ] **Step 6.6: Start test Postgres and run (empty) test suite**

```bash
docker compose -f docker-compose.test.yml up -d
pnpm test
```

Expected: Vitest reports `No test files found` and exits 0.

- [ ] **Step 6.7: Commit**

```bash
git add -A
git commit -m "test: set up vitest with hermetic postgres"
```

---

### Task 7: `provisionDefaultWorkspace` helper (TDD)

Core invariant of the system: every user always has exactly one workspace with `role=OWNER`, and calling the provisioner twice never creates a second workspace.

**Files:**
- Create: `tests/lib/workspace.test.ts`, `src/lib/workspace.ts`

- [ ] **Step 7.1: Write failing tests**

Create `tests/lib/workspace.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function makeUser(overrides: Partial<{ name: string; email: string }> = {}) {
  return prisma.user.create({
    data: {
      email: overrides.email ?? `${Math.random().toString(36).slice(2)}@example.com`,
      name: overrides.name ?? null,
    },
  });
}

describe("provisionDefaultWorkspace", () => {
  it("creates a workspace, membership, and sets defaultWorkspaceId", async () => {
    const user = await makeUser({ name: "Alice Example" });

    await provisionDefaultWorkspace(user.id);

    const reloaded = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { memberships: { include: { workspace: true } } },
    });

    expect(reloaded.memberships).toHaveLength(1);
    expect(reloaded.memberships[0]!.role).toBe("OWNER");
    expect(reloaded.memberships[0]!.workspace.name).toBe("Alice's workspace");
    expect(reloaded.defaultWorkspaceId).toBe(reloaded.memberships[0]!.workspaceId);
  });

  it("falls back to 'My workspace' when user has no name", async () => {
    const user = await makeUser({ name: undefined });

    await provisionDefaultWorkspace(user.id);

    const ws = await prisma.workspace.findFirstOrThrow({
      where: { memberships: { some: { userId: user.id } } },
    });
    expect(ws.name).toBe("My workspace");
  });

  it("is idempotent — running twice creates exactly one workspace", async () => {
    const user = await makeUser({ name: "Bob" });

    await provisionDefaultWorkspace(user.id);
    await provisionDefaultWorkspace(user.id);

    const count = await prisma.workspace.count({
      where: { memberships: { some: { userId: user.id } } },
    });
    expect(count).toBe(1);
  });
});
```

- [ ] **Step 7.2: Run tests to verify they fail**

```bash
pnpm test
```

Expected: FAIL with `Cannot find module '@/lib/workspace'` or equivalent.

- [ ] **Step 7.3: Implement `src/lib/workspace.ts`**

```typescript
import { prisma } from "@/lib/prisma";

export async function provisionDefaultWorkspace(userId: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { memberships: true },
    });

    if (user.defaultWorkspaceId && user.memberships.length > 0) {
      return user.defaultWorkspaceId;
    }

    const firstName = user.name?.trim().split(/\s+/)[0];
    const workspaceName = firstName ? `${firstName}'s workspace` : "My workspace";

    const workspace = await tx.workspace.create({ data: { name: workspaceName } });

    await tx.workspaceMembership.create({
      data: { userId: user.id, workspaceId: workspace.id, role: "OWNER" },
    });

    await tx.user.update({
      where: { id: user.id },
      data: { defaultWorkspaceId: workspace.id },
    });

    return workspace.id;
  });
}
```

- [ ] **Step 7.4: Run tests to verify they pass**

```bash
pnpm test
```

Expected: all three tests pass.

- [ ] **Step 7.5: Commit**

```bash
git add src/lib/workspace.ts tests/lib/workspace.test.ts
git commit -m "feat: add provisionDefaultWorkspace with idempotent workspace creation"
```

---

### Task 8: Install Auth.js + Prisma adapter + Google provider

**Files:**
- Create: `src/lib/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`

- [ ] **Step 8.1: Install dependencies**

```bash
pnpm add next-auth@beta @auth/prisma-adapter
```

(`next-auth@beta` is Auth.js v5.)

- [ ] **Step 8.2: Create Google OAuth credentials**

This step is manual and not automatable:
1. Go to https://console.cloud.google.com → APIs & Services → Credentials.
2. Create OAuth 2.0 Client ID → Web application.
3. Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google` (add the production URL after Task 25).
4. Copy the client ID and secret into `.env.local` under `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

- [ ] **Step 8.3: Write `src/lib/auth.ts`**

```typescript
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

export const { handlers, auth, signIn, signOut } = NextAuth({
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
  pages: {
    signIn: "/sign-in",
  },
});
```

- [ ] **Step 8.4: Write the auth API route**

`src/app/api/auth/[...nextauth]/route.ts`:

```typescript
import { handlers } from "@/lib/auth";

export const { GET, POST } = handlers;
```

- [ ] **Step 8.5: Verify typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 8.6: Commit**

```bash
git add src/lib/auth.ts src/app/api/auth package.json pnpm-lock.yaml
git commit -m "feat: configure auth.js v5 with google provider and prisma adapter"
```

---

### Task 9: `/sign-in` page

Minimal page — branding later. Single "Continue with Google" button.

**Files:**
- Create: `src/app/(auth)/sign-in/page.tsx`, `src/components/SignInButton.tsx`

- [ ] **Step 9.1: Write the client `SignInButton` component**

`src/components/SignInButton.tsx`:

```typescript
"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";

export function SignInButton() {
  return (
    <Button
      onClick={() => signIn("google", { callbackUrl: "/calendar" })}
      className="w-full"
      size="lg"
    >
      Continue with Google
    </Button>
  );
}
```

- [ ] **Step 9.2: Write the sign-in page**

`src/app/(auth)/sign-in/page.tsx`:

```typescript
import { SignInButton } from "@/components/SignInButton";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SignInPage() {
  const session = await auth();
  if (session) redirect("/calendar");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Book Commander</h1>
          <p className="text-sm text-muted-foreground">Sign in to manage your bookings.</p>
        </div>
        <SignInButton />
      </div>
    </main>
  );
}
```

- [ ] **Step 9.3: Visual smoke check**

```bash
pnpm dev
```

Visit `http://localhost:3000/sign-in`. Expected: centered card with heading and a button. Click button → redirects to Google → if you filled in real creds, you are bounced back. If creds are empty, you'll see an error — that is fine for now; we'll wire fully in Task 14.

Stop the server.

- [ ] **Step 9.4: Commit**

```bash
git add src/app/\(auth\)/sign-in src/components/SignInButton.tsx
git commit -m "feat: add /sign-in page with google button"
```

---

### Task 10: Root `/` route and protected-layout skeleton

`/` redirects based on session. Authenticated routes live in the `(app)` route group and will share the AppShell layout (built in Task 12).

**Files:**
- Modify: `src/app/page.tsx` (replace scaffold content)

- [ ] **Step 10.1: Replace `src/app/page.tsx`**

```typescript
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function Home() {
  const session = await auth();
  redirect(session ? "/calendar" : "/sign-in");
}
```

- [ ] **Step 10.2: Typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 10.3: Commit**

```bash
git add src/app/page.tsx
git commit -m "feat: redirect / based on session"
```

---

### Task 11: AppShell + responsive navigation

Server component that wraps authenticated routes. Mobile: top header + bottom tab bar. Desktop: top header + left side nav. The layout file for the `(app)` route group calls `auth()` once and passes the session down.

**Files:**
- Create: `src/app/(app)/layout.tsx`, `src/components/AppShell.tsx`, `src/components/BottomTabBar.tsx`, `src/components/SideNav.tsx`

- [ ] **Step 11.1: Add the Avatar and DropdownMenu shadcn components**

```bash
pnpm dlx shadcn@latest add avatar dropdown-menu
```

- [ ] **Step 11.2: Write `src/components/BottomTabBar.tsx`**

```typescript
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Users, ListTodo } from "lucide-react";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/procedures", label: "Procedures", icon: ListTodo },
];

export function BottomTabBar() {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-stretch border-t bg-background md:hidden"
      aria-label="Primary"
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 text-xs",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 11.3: Write `src/components/SideNav.tsx`**

```typescript
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Users, ListTodo } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/procedures", label: "Procedures", icon: ListTodo },
];

export function SideNav() {
  const pathname = usePathname();
  return (
    <aside
      className="hidden w-56 shrink-0 border-r md:flex md:flex-col md:gap-1 md:py-4"
      aria-label="Primary"
    >
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "mx-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm",
              active
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </aside>
  );
}
```

- [ ] **Step 11.4: Install the lucide icons package**

```bash
pnpm add lucide-react
```

- [ ] **Step 11.5: Write `src/components/AppShell.tsx`**

```typescript
import { ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BottomTabBar } from "./BottomTabBar";
import { SideNav } from "./SideNav";
import { signOut } from "@/lib/auth";

type Props = {
  workspaceName: string;
  userName: string | null;
  userImage: string | null;
  children: ReactNode;
};

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/sign-in" });
}

export function AppShell({ workspaceName, userName, userImage, children }: Props) {
  const initial = userName?.[0]?.toUpperCase() ?? "?";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4">
        <div className="text-sm font-medium">{workspaceName}</div>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Account menu">
            <Avatar className="h-8 w-8">
              {userImage ? <AvatarImage src={userImage} alt="" /> : null}
              <AvatarFallback>{initial}</AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <form action={signOutAction}>
              <DropdownMenuItem asChild>
                <button type="submit" className="w-full text-left">
                  Sign out
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="flex flex-1">
        <SideNav />
        <main className="flex-1 pb-20 md:pb-6">{children}</main>
      </div>
      <BottomTabBar />
    </div>
  );
}
```

- [ ] **Step 11.6: Write `src/app/(app)/layout.tsx`**

```typescript
import { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    include: { defaultWorkspace: true },
  });

  const workspaceName = user.defaultWorkspace?.name ?? "My workspace";

  return (
    <AppShell
      workspaceName={workspaceName}
      userName={user.name}
      userImage={user.image}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 11.7: Typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 11.8: Commit**

```bash
git add -A
git commit -m "feat: add responsive AppShell with bottom tabs and side nav"
```

---

### Task 12: Stub pages for Calendar, Customers, Procedures

**Files:**
- Create: `src/app/(app)/calendar/page.tsx`, `src/app/(app)/customers/page.tsx`, `src/app/(app)/procedures/page.tsx`

- [ ] **Step 12.1: Write calendar stub**

`src/app/(app)/calendar/page.tsx`:

```typescript
export default function CalendarPage() {
  return (
    <section className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Calendar</h1>
      <p className="mt-2 text-sm text-muted-foreground">Bookings view is coming soon.</p>
    </section>
  );
}
```

- [ ] **Step 12.2: Write customers stub**

`src/app/(app)/customers/page.tsx`:

```typescript
export default function CustomersPage() {
  return (
    <section className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Customers</h1>
      <p className="mt-2 text-sm text-muted-foreground">Customer management is coming soon.</p>
    </section>
  );
}
```

- [ ] **Step 12.3: Write procedures stub**

`src/app/(app)/procedures/page.tsx`:

```typescript
export default function ProceduresPage() {
  return (
    <section className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Procedures</h1>
      <p className="mt-2 text-sm text-muted-foreground">Procedures list is coming soon.</p>
    </section>
  );
}
```

- [ ] **Step 12.4: Commit**

```bash
git add src/app/\(app\)
git commit -m "feat: add calendar, customers, procedures stub pages"
```

---

### Task 13: Install GraphQL Yoga + Pothos + graphql

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`

- [ ] **Step 13.1: Install**

```bash
pnpm add graphql graphql-yoga @pothos/core
```

- [ ] **Step 13.2: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add graphql yoga and pothos"
```

---

### Task 14: GraphQL context factory (TDD)

The context factory is the single place that extracts session + workspaceId and attaches them to every resolver's `ctx`. If no session, it throws a sentinel that the Yoga handler turns into a 401.

**Files:**
- Create: `src/graphql/context.ts`, `tests/graphql/context.test.ts`

- [ ] **Step 14.1: Write failing test**

`tests/graphql/context.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { buildContext, UnauthenticatedError } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

describe("buildContext", () => {
  it("throws UnauthenticatedError when no session is provided", async () => {
    await expect(buildContext(null)).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("returns { userId, workspaceId, prisma } for a valid session", async () => {
    const user = await prisma.user.create({
      data: { email: "ctx@example.com", name: "Ctx User" },
    });
    const workspaceId = await provisionDefaultWorkspace(user.id);

    const ctx = await buildContext({ user: { id: user.id } });
    expect(ctx.userId).toBe(user.id);
    expect(ctx.workspaceId).toBe(workspaceId);
    expect(ctx.prisma).toBe(prisma);
  });

  it("repairs a user whose defaultWorkspaceId is missing", async () => {
    const user = await prisma.user.create({
      data: { email: "orphan@example.com", name: "Orphan" },
    });

    const ctx = await buildContext({ user: { id: user.id } });
    expect(ctx.workspaceId).toBeDefined();

    const reloaded = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(reloaded.defaultWorkspaceId).toBe(ctx.workspaceId);
  });
});
```

- [ ] **Step 14.2: Run tests to see them fail**

```bash
pnpm test tests/graphql/context.test.ts
```

Expected: FAIL with "Cannot find module '@/graphql/context'".

- [ ] **Step 14.3: Implement `src/graphql/context.ts`**

```typescript
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import type { Session } from "next-auth";

export class UnauthenticatedError extends Error {
  constructor() {
    super("Unauthenticated");
    this.name = "UnauthenticatedError";
  }
}

export type GraphQLContext = {
  userId: string;
  workspaceId: string;
  prisma: typeof prisma;
};

type MinimalSession = Pick<Session, "user"> | null;

export async function buildContext(session: MinimalSession): Promise<GraphQLContext> {
  if (!session?.user?.id) throw new UnauthenticatedError();
  const userId = session.user.id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { defaultWorkspaceId: true },
  });
  if (!user) throw new UnauthenticatedError();

  const workspaceId = user.defaultWorkspaceId ?? (await provisionDefaultWorkspace(userId));

  return { userId, workspaceId, prisma };
}
```

- [ ] **Step 14.4: Run tests to verify they pass**

```bash
pnpm test tests/graphql/context.test.ts
```

Expected: all three tests pass.

- [ ] **Step 14.5: Commit**

```bash
git add src/graphql/context.ts tests/graphql/context.test.ts
git commit -m "feat: add graphql context factory with session guard"
```

---

### Task 15: Pothos schema builder + User and Workspace types

**Files:**
- Create: `src/graphql/builder.ts`, `src/graphql/types/User.ts`, `src/graphql/types/Workspace.ts`, `src/graphql/schema.ts`

- [ ] **Step 15.1: Write the builder**

`src/graphql/builder.ts`:

```typescript
import SchemaBuilder from "@pothos/core";
import type { GraphQLContext } from "./context";

export type SchemaTypes = {
  Context: GraphQLContext;
};

export const builder = new SchemaBuilder<SchemaTypes>({});

builder.queryType({});
```

- [ ] **Step 15.2: Write the User type**

`src/graphql/types/User.ts`:

```typescript
import { builder } from "../builder";

export const UserRef = builder.objectRef<{
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}>("User");

UserRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    email: t.exposeString("email"),
    name: t.exposeString("name", { nullable: true }),
    image: t.exposeString("image", { nullable: true }),
  }),
});

builder.queryField("me", (t) =>
  t.field({
    type: UserRef,
    resolve: async (_parent, _args, ctx) => {
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
      return user;
    },
  }),
);
```

- [ ] **Step 15.3: Write the Workspace type**

`src/graphql/types/Workspace.ts`:

```typescript
import { builder } from "../builder";

export const WorkspaceRef = builder.objectRef<{
  id: string;
  name: string;
}>("Workspace");

WorkspaceRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
  }),
});

builder.queryField("currentWorkspace", (t) =>
  t.field({
    type: WorkspaceRef,
    resolve: async (_parent, _args, ctx) => {
      return ctx.prisma.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
    },
  }),
);
```

- [ ] **Step 15.4: Write the schema assembly**

`src/graphql/schema.ts`:

```typescript
import "./types/User";
import "./types/Workspace";
import { builder } from "./builder";

export const schema = builder.toSchema();
```

- [ ] **Step 15.5: Typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 15.6: Commit**

```bash
git add src/graphql
git commit -m "feat: add pothos schema with me and currentWorkspace queries"
```

---

### Task 16: Resolver integration test (TDD)

Run `me` and `currentWorkspace` through an in-memory Yoga instance to prove the schema + context + resolvers all cohere.

**Files:**
- Create: `tests/graphql/resolvers.test.ts`

- [ ] **Step 16.1: Write the test**

`tests/graphql/resolvers.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { createYoga } from "graphql-yoga";
import { schema } from "@/graphql/schema";
import { buildContext } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function querySchema(query: string, userId: string | null) {
  const yoga = createYoga({
    schema,
    context: () => buildContext(userId ? { user: { id: userId } } : null),
  });
  const res = await yoga.fetch("http://local/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}

describe("GraphQL resolvers", () => {
  it("me returns the current user", async () => {
    const user = await prisma.user.create({
      data: { email: "me@example.com", name: "Me Example", image: "https://img/1" },
    });
    await provisionDefaultWorkspace(user.id);

    const { body } = await querySchema("{ me { id email name image } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as any).me).toMatchObject({
      id: user.id,
      email: "me@example.com",
      name: "Me Example",
      image: "https://img/1",
    });
  });

  it("currentWorkspace returns the user's default workspace", async () => {
    const user = await prisma.user.create({
      data: { email: "ws@example.com", name: "Workspace User" },
    });
    const workspaceId = await provisionDefaultWorkspace(user.id);

    const { body } = await querySchema("{ currentWorkspace { id name } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as any).currentWorkspace).toMatchObject({
      id: workspaceId,
      name: "Workspace User's workspace",
    });
  });
});
```

- [ ] **Step 16.2: Run the test**

```bash
pnpm test tests/graphql/resolvers.test.ts
```

Expected: both tests pass.

- [ ] **Step 16.3: Commit**

```bash
git add tests/graphql/resolvers.test.ts
git commit -m "test: integration test for me and currentWorkspace resolvers"
```

---

### Task 17: `/api/graphql` Yoga route

HTTP entry point. Reads session via `auth()`, calls `buildContext`, returns 401 on `UnauthenticatedError`.

**Files:**
- Create: `src/app/api/graphql/route.ts`

- [ ] **Step 17.1: Write the route**

The handler builds the context (which needs `auth()` — not available inside Yoga's context callback because it reads `headers()`/`cookies()` from Next's async request context) and passes it to `yoga.handleRequest(req, serverContext)`. Yoga merges `serverContext` into every resolver's `ctx` argument, so `userId`, `workspaceId`, and `prisma` are available to resolvers as typed.

```typescript
import { createYoga } from "graphql-yoga";
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildContext, UnauthenticatedError } from "@/graphql/context";
import { schema } from "@/graphql/schema";

const yoga = createYoga({
  schema,
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
});

async function handler(req: NextRequest) {
  const session = await auth();
  try {
    const context = await buildContext(session);
    return yoga.handleRequest(req, context);
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return new Response(JSON.stringify({ errors: [{ message: "Unauthenticated" }] }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }
    throw err;
  }
}

export { handler as GET, handler as POST, handler as OPTIONS };
```

- [ ] **Step 17.2: Run typecheck**

```bash
pnpm typecheck
```

Expected: exit 0.

- [ ] **Step 17.3: Manual smoke check (skip if no real Google creds yet)**

Only works after Task 8's Google creds are populated and you've actually signed in once. If that's not true, skip to commit.

```bash
pnpm dev
# In another shell, sign in via the browser. Then:
curl -i -H "content-type: application/json" \
  -H "Cookie: <paste session cookie from devtools>" \
  -d '{"query":"{ me { email } }"}' \
  http://localhost:3000/api/graphql
```

Expected: HTTP 200 with `{"data":{"me":{"email":"..."}}}`.

`curl` without cookie should return HTTP 401.

- [ ] **Step 17.4: Commit**

```bash
git add src/app/api/graphql
git commit -m "feat: wire graphql yoga route with auth guard"
```

---

### Task 18: Wire `me` query into the AppShell header

Replace the direct Prisma call in the layout with a GraphQL fetch — this proves the end-to-end pipeline (client → Yoga → Pothos → Prisma) powers real UI.

**Files:**
- Create: `src/lib/graphql-client.ts`
- Modify: `src/app/(app)/layout.tsx`

- [ ] **Step 18.1: Install `graphql-request`**

```bash
pnpm add graphql-request
```

- [ ] **Step 18.2: Write `src/lib/graphql-client.ts`**

```typescript
import { GraphQLClient } from "graphql-request";
import { headers } from "next/headers";

export async function serverGraphQLClient(): Promise<GraphQLClient> {
  const headersList = await headers();
  const cookie = headersList.get("cookie") ?? "";
  const baseUrl = process.env.AUTH_URL ?? "http://localhost:3000";
  return new GraphQLClient(`${baseUrl}/api/graphql`, {
    headers: cookie ? { cookie } : {},
  });
}
```

- [ ] **Step 18.3: Update `src/app/(app)/layout.tsx`**

Replace the Prisma call with a GraphQL call:

```typescript
import { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { AppShell } from "@/components/AppShell";

type MeResult = {
  me: { name: string | null; image: string | null };
  currentWorkspace: { name: string };
};

const ME_QUERY = /* GraphQL */ `
  query Me {
    me { name image }
    currentWorkspace { name }
  }
`;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");

  const client = await serverGraphQLClient();
  const data = await client.request<MeResult>(ME_QUERY);

  return (
    <AppShell
      workspaceName={data.currentWorkspace.name}
      userName={data.me.name}
      userImage={data.me.image}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 18.4: Typecheck and lint**

```bash
pnpm typecheck && pnpm lint
```

Expected: both exit 0.

- [ ] **Step 18.5: Commit**

```bash
git add -A
git commit -m "feat: fetch me and currentWorkspace via graphql in app layout"
```

---

### Task 19: Playwright smoke test with direct-DB session bootstrap

Authenticating in E2E without talking to Google: instead of adding a test-only provider (which runs into known Auth.js v5 friction between Credentials providers and database sessions), we mint a valid `Session` row and set the session cookie in Playwright directly. The app's auth flow is completely untouched — `auth()` looks up the session in the DB just like it does in production.

**Files:**
- Create: `playwright.config.ts`, `e2e/fixtures.ts`, `e2e/smoke.spec.ts`

- [ ] **Step 19.1: Install Playwright**

```bash
pnpm add -D @playwright/test
pnpm dlx playwright install --with-deps chromium
```

- [ ] **Step 19.2: Write `playwright.config.ts`**

```typescript
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: "pnpm dotenv -e .env.test -- next dev --port 3000",
    port: 3000,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NODE_ENV: "test" },
  },
  reporter: "list",
});
```

- [ ] **Step 19.3: Write `e2e/fixtures.ts`**

Creates a `User`, provisions their workspace, inserts a `Session` row, and sets the `authjs.session-token` cookie in Playwright's browser context. After that, the app behaves exactly as if the user had signed in via Google.

```typescript
import { test as base, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type Fixtures = {
  signInAs: (email: string, name: string) => Promise<{ userId: string; workspaceId: string }>;
};

async function provisionTestUser(email: string, name: string) {
  const { provisionDefaultWorkspace } = await import("../src/lib/workspace");
  const user = await prisma.user.upsert({
    where: { email },
    update: { name },
    create: { email, name },
  });
  const workspaceId = await provisionDefaultWorkspace(user.id);
  return { userId: user.id, workspaceId };
}

export const test = base.extend<Fixtures>({
  signInAs: async ({ context }, use) => {
    await use(async (email, name) => {
      const { userId, workspaceId } = await provisionTestUser(email, name);

      const sessionToken = randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + 1000 * 60 * 60 * 24);
      await prisma.session.create({
        data: { sessionToken, userId, expires },
      });

      await context.addCookies([
        {
          name: "authjs.session-token",
          value: sessionToken,
          domain: "localhost",
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
          expires: Math.floor(expires.getTime() / 1000),
        },
      ]);

      return { userId, workspaceId };
    });
  },
});

export { expect };
```

- [ ] **Step 19.4: Write `e2e/smoke.spec.ts`**

```typescript
import { test, expect } from "./fixtures";

test("signed-in user sees their workspace name and can sign out", async ({ page, signInAs }) => {
  await signInAs("smoke@example.com", "Smoke Test");

  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.getByText("Smoke's workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();

  await page.getByLabel("Account menu").click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();

  await expect(page).toHaveURL(/\/sign-in/);
});
```

- [ ] **Step 19.5: Add scripts**

In `package.json`:

```json
"e2e": "dotenv -e .env.test -- playwright test",
"e2e:ui": "dotenv -e .env.test -- playwright test --ui"
```

Both the Playwright process (for the fixture's Prisma client) and the Next dev server started via `webServer` need `.env.test`. The outer `dotenv` handles the former; the `webServer.command` already handles the latter.

- [ ] **Step 19.6: Run the smoke test**

```bash
docker compose -f docker-compose.test.yml up -d
pnpm dotenv -e .env.test -- prisma migrate deploy
pnpm e2e
```

Expected: smoke test passes.

- [ ] **Step 19.7: Commit**

```bash
git add -A
git commit -m "test: add playwright smoke test using direct db session bootstrap"
```

---

### Task 20: GitHub Actions CI

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 20.1: Write the workflow**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  ci:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: bc
          POSTGRES_PASSWORD: bc
          POSTGRES_DB: book_commander_test
        ports:
          - 5433:5432
        options: >-
          --health-cmd="pg_isready -U bc"
          --health-interval=5s
          --health-timeout=3s
          --health-retries=10

    env:
      DATABASE_URL: postgresql://bc:bc@localhost:5433/book_commander_test
      DIRECT_URL: postgresql://bc:bc@localhost:5433/book_commander_test
      AUTH_SECRET: test-secret-not-used-for-real
      AUTH_URL: http://localhost:3000
      NODE_ENV: test

    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
        with:
          version: 9

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm

      - run: pnpm install --frozen-lockfile

      - run: pnpm prisma migrate deploy

      - run: pnpm typecheck
      - run: pnpm lint
      - run: pnpm test:ci

      - run: pnpm build

      - run: pnpm dlx playwright install --with-deps chromium
      - run: pnpm e2e
```

- [ ] **Step 20.2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add github actions workflow for typecheck, lint, tests, build, e2e"
```

---

### Task 21: Vercel deploy wiring

**Files:**
- Modify: `package.json` (adds `vercel-build` script)
- Create/Modify: `README.md` (setup section)

- [ ] **Step 21.1: Add `vercel-build` script**

In `package.json` scripts:

```json
"vercel-build": "prisma migrate deploy && next build"
```

- [ ] **Step 21.2: Write `README.md`**

```markdown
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
```

- [ ] **Step 21.3: Commit**

```bash
git add README.md package.json
git commit -m "docs: add README and vercel-build script"
```

---

### Task 22: Push to GitHub and connect Vercel (manual, user-driven)

This task is not automatable. The implementer runs the git push and walks the user through the Vercel + Neon setup. Record what was done in the PR / commit trail but do not attempt to scrape or script it.

- [ ] **Step 22.1: Push to GitHub**

```bash
git push -u origin main
```

Expected: commits appear at https://github.com/eugene-bakaev/book-commander.

- [ ] **Step 22.2: Create Neon project and two branches**

1. Sign in at https://neon.tech → New Project → `book-commander`, region closest to the user.
2. In the project, create a branch `dev` (the default branch is `main` / production).
3. Copy both the pooled (`?sslmode=require&pgbouncer=true`) and direct (`?sslmode=require`) connection strings for the `main` branch.

- [ ] **Step 22.3: Connect Vercel**

1. https://vercel.com/new → Import `eugene-bakaev/book-commander`.
2. Framework preset: Next.js (auto-detected).
3. Before deploying, add environment variables under "Environment Variables":
   - `DATABASE_URL` = Neon pooled URL (main branch)
   - `DIRECT_URL` = Neon direct URL (main branch)
   - `AUTH_SECRET` = `openssl rand -base64 32` output
   - `AUTH_URL` = Vercel production URL (set after first deploy)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — reuse the ones from Task 8, and add the production redirect URI `<vercel-url>/api/auth/callback/google` in Google Cloud Console.
4. Deploy. The build runs `prisma migrate deploy && next build`.
5. After the first successful deploy, update `AUTH_URL` to the actual production URL and redeploy.

- [ ] **Step 22.4: End-to-end validation on production**

Visit the production URL. Sign in with Google. Verify:

1. You land on `/calendar`.
2. Header shows your name avatar and a workspace named after your first name.
3. `pnpm prisma studio --schema prisma/schema.prisma` (against prod `DATABASE_URL` temporarily) shows one `User`, one `Workspace`, one `WorkspaceMembership` with role `OWNER`.

- [ ] **Step 22.5: Sub-project #1 is done**

No further commit. Create a GitHub release / tag if desired:

```bash
git tag -a foundation-auth-v1 -m "Foundation + Auth shipped"
git push origin foundation-auth-v1
```

---

## Definition of Done checklist

After Task 22, confirm:

- [ ] `main` branch is deployed to Vercel and reachable.
- [ ] Google sign-in succeeds end-to-end in production.
- [ ] On first sign-in, Neon contains one row each in `User`, `Workspace`, `WorkspaceMembership`.
- [ ] Header shows the user's avatar and workspace name, fetched via the GraphQL `me`/`currentWorkspace` query.
- [ ] All three tab stubs (`/calendar`, `/customers`, `/procedures`) render inside the AppShell.
- [ ] Sign-out returns to `/sign-in` and invalidates the session.
- [ ] GitHub Actions CI is green on `main`.
- [ ] Vitest and Playwright suites pass locally and in CI.
