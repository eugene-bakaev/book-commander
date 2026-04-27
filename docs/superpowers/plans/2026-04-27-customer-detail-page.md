# Customer Detail Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `/customers/[id]` detail page showing overview, lifetime stats (counts, last/next visit, total spent), and split past/future bookings with server-side pagination. Plus link rows on `/customers` list, "+ Add booking" deep link to calendar, edit/delete inline.

**Architecture:** Server component reads single GraphQL query that returns the customer with `stats`, `upcomingBookings`, and `pastBookings(skip, take)`. Stats are computed via Prisma aggregates (cheap regardless of history size). "Show more" bumps a `?past=N` URL param and re-renders server-side. New shared `<BookingRow>` extracts the row pattern from the existing dashboard so both pages render bookings the same way.

**Tech Stack:** Next.js 16 App Router (server + client components), Prisma 6, Pothos GraphQL builder, GraphQL Yoga, Vitest + Postgres (docker-compose), Tailwind, shadcn primitives, Base UI dialog.

**Spec:** [docs/superpowers/specs/2026-04-27-customer-detail-page-design.md](../specs/2026-04-27-customer-detail-page-design.md)

---

## File Map

| File | Purpose |
|---|---|
| `src/lib/customers.ts` | Add `getCustomer`, `getCustomerStats`, `listCustomerUpcomingBookings`, `listCustomerPastBookings` |
| `src/graphql/types/Customer.ts` | Add `customer(id)` query + `stats`, `upcomingBookings`, `pastBookings` fields + `CustomerStats` type |
| `src/graphql/types/Booking.ts` | Add `price` to `BookingProcedureSummary` |
| `src/components/BookingRow.tsx` | **New** — shared booking row (used by dashboard + customer detail) |
| `src/app/(app)/dashboard/page.tsx` | Refactor to use `<BookingRow>` |
| `src/app/(app)/customers/[id]/page.tsx` | **New** — server component |
| `src/app/(app)/customers/[id]/CustomerDetailActions.tsx` | **New** — Edit/Delete client component |
| `src/app/(app)/customers/actions.ts` | Add `deleteCustomerWithResultAction` returning `ActionResult` |
| `src/app/(app)/customers/CustomersList.tsx` | Wrap row name in `<Link>` to detail page |
| `src/app/(app)/calendar/page.tsx` | Read `?customer=<id>` query param, pass to `CalendarClient` |
| `src/app/(app)/calendar/CalendarClient.tsx` | Pre-select customer from prop in new-booking dialog |
| `tests/lib/customers.test.ts` | Add tests for the four new lib functions |

---

## Task 0: Worktree setup

**Files:**
- Create: `.worktrees/feature-customer-detail`

- [ ] **Step 1: Verify clean working tree on main**

```bash
git status
git branch --show-current
```

Expected: `main`, no uncommitted changes (or only `.env.example` if it's in your local config).

- [ ] **Step 2: Create the worktree on a new feature branch**

```bash
git worktree add .worktrees/feature-customer-detail -b feature/customer-detail
cd .worktrees/feature-customer-detail
```

Expected: `Preparing worktree (new branch 'feature/customer-detail')`

- [ ] **Step 3: Verify `.worktrees/` is gitignored**

```bash
git check-ignore -q .worktrees && echo IGNORED || echo NOT_IGNORED
```

Expected: `IGNORED`. If `NOT_IGNORED`, add `.worktrees/` to `.gitignore` and commit on main before continuing.

- [ ] **Step 4: Install dependencies in the worktree**

```bash
pnpm install
```

Expected: `Done in <N>s` with no errors.

- [ ] **Step 5: Verify baseline tests pass**

```bash
pnpm test
```

Expected: 71 tests passing, 0 failing. If anything fails, stop and report — do not continue until baseline is green.

- [ ] **Step 6: Verify typecheck and lint clean**

```bash
pnpm typecheck && pnpm lint
```

Expected: both exit cleanly with no output beyond their banner.

---

## Task 1: Add `price` to BookingProcedureSummary GraphQL type

This unblocks computing "total spent" from a booking's embedded procedure shape — without it the customer detail page would need a second query for procedure prices.

**Files:**
- Modify: `src/graphql/types/Booking.ts`
- Modify: `src/lib/bookings.ts` (the `BookingWithRelations` type already includes the procedure relation, but verify `select` includes `price`)

- [ ] **Step 1: Update the embedded procedure shape's TS type and GraphQL field**

Edit `src/graphql/types/Booking.ts`. Replace the `BookingProcedureSummaryRef` block:

```typescript
import type { Decimal } from "@prisma/client/runtime/library";

const BookingProcedureSummaryRef = builder.objectRef<{
  id: string;
  name: string;
  price: Decimal | null;
}>("BookingProcedureSummary");
BookingProcedureSummaryRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    price: t.float({
      nullable: true,
      resolve: (p) => (p.price != null ? p.price.toNumber() : null),
    }),
  }),
});
```

- [ ] **Step 2: Make sure the booking resolver selects `price` in the include**

Open `src/lib/bookings.ts` and find `listBookings`. The `include.procedure.select` must contain `price: true`. If it doesn't, add it:

```typescript
include: {
  customer: { select: { id: true, name: true } },
  procedure: { select: { id: true, name: true, price: true } },
},
```

Apply the same change anywhere else `listBookings` (or its peers like `getBooking`) selects procedure fields. Search for `procedure: { select` in `src/lib/bookings.ts` and ensure every match includes `price: true`.

- [ ] **Step 3: Run typecheck and tests**

```bash
pnpm typecheck && pnpm test
```

Expected: typecheck clean, all 71 tests still pass. If a booking test asserts the exact shape of `procedure` (e.g. `{ id, name }` without `price`), update it to include `price`.

- [ ] **Step 4: Commit**

```bash
git add src/graphql/types/Booking.ts src/lib/bookings.ts
git commit -m "$(cat <<'EOF'
feat(graphql): expose procedure price on embedded booking shape

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Lib — `getCustomer(ctx, id)`

**Files:**
- Modify: `src/lib/customers.ts`
- Test: `tests/lib/customers.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `tests/lib/customers.test.ts`:

```typescript
import { getCustomer } from "@/lib/customers";

describe("getCustomer", () => {
  it("returns the customer when id matches the workspace", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Jane" },
    });
    const result = await getCustomer(ctx, c.id);
    expect(result?.id).toBe(c.id);
    expect(result?.name).toBe("Jane");
  });

  it("returns null when the id does not exist", async () => {
    const ctx = await makeCtx();
    const result = await getCustomer(ctx, "non-existent-id");
    expect(result).toBeNull();
  });

  it("returns null for a customer in another workspace", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Foreign" },
    });
    const result = await getCustomer(ctx, foreign.id);
    expect(result).toBeNull();
  });
});
```

Also add `getCustomer` to the imports near the top:

```typescript
import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from "@/lib/customers";
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
pnpm test -- customers.test
```

Expected: 3 new tests fail with `getCustomer is not a function` (or import error).

- [ ] **Step 3: Implement `getCustomer`**

Add to `src/lib/customers.ts`:

```typescript
export async function getCustomer(ctx: GraphQLContext, id: string) {
  return ctx.prisma.customer.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
  });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
pnpm test -- customers.test
```

Expected: all `getCustomer` tests pass; existing `listCustomers`, `createCustomer`, `updateCustomer`, `deleteCustomer` tests still pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers.ts tests/lib/customers.test.ts
git commit -m "$(cat <<'EOF'
feat(customers): add getCustomer lib function

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Lib — `getCustomerStats(ctx, customerId)`

**Files:**
- Modify: `src/lib/customers.ts`
- Test: `tests/lib/customers.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `tests/lib/customers.test.ts`:

```typescript
import { getCustomerStats } from "@/lib/customers";

async function makeBooking(
  ctx: GraphQLContext,
  customerId: string,
  procedureId: string,
  startsAt: Date,
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW" = "SCHEDULED",
) {
  return prisma.booking.create({
    data: {
      workspaceId: ctx.workspaceId,
      customerId,
      procedureId,
      startsAt,
      durationMinutes: 60,
      status,
    },
  });
}

describe("getCustomerStats", () => {
  it("returns all-zero stats when the customer has no bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Empty" },
    });
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats).toEqual({
      totalBookings: 0,
      completedBookings: 0,
      noShowBookings: 0,
      cancelledBookings: 0,
      pastBookingsCount: 0,
      lastVisit: null,
      nextVisit: null,
      totalSpent: 0,
    });
  });

  it("counts bookings by status", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Mixed" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Mani" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "NO_SHOW");
    await makeBooking(ctx, c.id, proc.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.totalBookings).toBe(5);
    expect(stats.completedBookings).toBe(2);
    expect(stats.noShowBookings).toBe(1);
    expect(stats.cancelledBookings).toBe(1);
  });

  it("computes pastBookingsCount as bookings with startsAt < now (any status)", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.pastBookingsCount).toBe(2);
  });

  it("returns the latest COMPLETED startsAt as lastVisit", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const older = new Date("2026-01-01T10:00:00Z");
    const newer = new Date("2026-03-01T10:00:00Z");
    await makeBooking(ctx, c.id, proc.id, older, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, newer, "COMPLETED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.lastVisit?.toISOString()).toBe(newer.toISOString());
  });

  it("returns null lastVisit when no COMPLETED bookings exist", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    await makeBooking(ctx, c.id, proc.id, new Date("2026-01-01"), "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.lastVisit).toBeNull();
  });

  it("returns the earliest future SCHEDULED startsAt as nextVisit", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const sooner = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
    const later = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, later, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, sooner, "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.nextVisit?.getTime()).toBe(sooner.getTime());
  });

  it("returns null nextVisit when no future SCHEDULED bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.nextVisit).toBeNull();
  });

  it("sums procedure.price for COMPLETED bookings into totalSpent", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const procA = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "A", price: "30.00" },
    });
    const procB = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "B", price: "45.50" },
    });
    const procFree = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Free" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, procA.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, procB.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, procFree.id, past, "COMPLETED");
    // SCHEDULED & CANCELLED should NOT contribute
    await makeBooking(ctx, c.id, procA.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, procA.id, new Date(Date.now() + 86400000), "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.totalSpent).toBe(75.5);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
pnpm test -- customers.test
```

Expected: all 8 `getCustomerStats` tests fail with `getCustomerStats is not a function`.

- [ ] **Step 3: Implement `getCustomerStats`**

Add the type and function to `src/lib/customers.ts`:

```typescript
export type CustomerStats = {
  totalBookings: number;
  completedBookings: number;
  noShowBookings: number;
  cancelledBookings: number;
  pastBookingsCount: number;
  lastVisit: Date | null;
  nextVisit: Date | null;
  totalSpent: number;
};

export async function getCustomerStats(
  ctx: GraphQLContext,
  customerId: string,
): Promise<CustomerStats> {
  const now = new Date();
  const [statusCounts, pastCount, lastVisitAgg, nextVisitAgg, completedRows] =
    await Promise.all([
      ctx.prisma.booking.groupBy({
        by: ["status"],
        where: { customerId, workspaceId: ctx.workspaceId },
        _count: { _all: true },
      }),
      ctx.prisma.booking.count({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          startsAt: { lt: now },
        },
      }),
      ctx.prisma.booking.aggregate({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "COMPLETED",
        },
        _max: { startsAt: true },
      }),
      ctx.prisma.booking.aggregate({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "SCHEDULED",
          startsAt: { gte: now },
        },
        _min: { startsAt: true },
      }),
      ctx.prisma.booking.findMany({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "COMPLETED",
        },
        select: { procedure: { select: { price: true } } },
      }),
    ]);

  let totalBookings = 0;
  let completedBookings = 0;
  let noShowBookings = 0;
  let cancelledBookings = 0;
  for (const row of statusCounts) {
    const n = row._count._all;
    totalBookings += n;
    if (row.status === "COMPLETED") completedBookings = n;
    else if (row.status === "NO_SHOW") noShowBookings = n;
    else if (row.status === "CANCELLED") cancelledBookings = n;
  }

  const totalSpent = completedRows.reduce(
    (sum, r) => sum + (r.procedure.price ? r.procedure.price.toNumber() : 0),
    0,
  );

  return {
    totalBookings,
    completedBookings,
    noShowBookings,
    cancelledBookings,
    pastBookingsCount: pastCount,
    lastVisit: lastVisitAgg._max.startsAt ?? null,
    nextVisit: nextVisitAgg._min.startsAt ?? null,
    totalSpent,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
pnpm test -- customers.test
```

Expected: all 8 `getCustomerStats` tests pass + existing tests still green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers.ts tests/lib/customers.test.ts
git commit -m "$(cat <<'EOF'
feat(customers): add getCustomerStats lib function

Aggregates booking counts, last/next visit, and total spent per customer
via four Prisma calls in parallel.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Lib — `listCustomerUpcomingBookings`

**Files:**
- Modify: `src/lib/customers.ts`
- Test: `tests/lib/customers.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `tests/lib/customers.test.ts`:

```typescript
import { listCustomerUpcomingBookings } from "@/lib/customers";

describe("listCustomerUpcomingBookings", () => {
  it("returns SCHEDULED bookings with startsAt >= now, ordered ascending", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const t1 = new Date(Date.now() + 1 * 86400000);
    const t2 = new Date(Date.now() + 2 * 86400000);
    const t3 = new Date(Date.now() + 3 * 86400000);
    await makeBooking(ctx, c.id, proc.id, t3, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, t1, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, t2, "SCHEDULED");

    const rows = await listCustomerUpcomingBookings(ctx, c.id);
    expect(rows.map((r) => r.startsAt.getTime())).toEqual([
      t1.getTime(),
      t2.getTime(),
      t3.getTime(),
    ]);
  });

  it("excludes past bookings and non-SCHEDULED statuses", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 86400000);
    const future = new Date(Date.now() + 86400000);
    await makeBooking(ctx, c.id, proc.id, past, "SCHEDULED");      // past — excluded
    await makeBooking(ctx, c.id, proc.id, future, "COMPLETED");    // future but not SCHEDULED — excluded
    await makeBooking(ctx, c.id, proc.id, future, "CANCELLED");    // excluded
    await makeBooking(ctx, c.id, proc.id, future, "NO_SHOW");      // excluded
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");    // included

    const rows = await listCustomerUpcomingBookings(ctx, c.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("SCHEDULED");
  });

  it("does not return bookings from other customers", async () => {
    const ctx = await makeCtx();
    const c1 = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Mine" },
    });
    const c2 = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Theirs" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const future = new Date(Date.now() + 86400000);
    await makeBooking(ctx, c2.id, proc.id, future, "SCHEDULED");
    await makeBooking(ctx, c1.id, proc.id, future, "SCHEDULED");

    const rows = await listCustomerUpcomingBookings(ctx, c1.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.customerId).toBe(c1.id);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
pnpm test -- customers.test
```

Expected: 3 new tests fail with `listCustomerUpcomingBookings is not a function`.

- [ ] **Step 3: Implement `listCustomerUpcomingBookings`**

Add to `src/lib/customers.ts`:

```typescript
export async function listCustomerUpcomingBookings(
  ctx: GraphQLContext,
  customerId: string,
) {
  return ctx.prisma.booking.findMany({
    where: {
      customerId,
      workspaceId: ctx.workspaceId,
      status: "SCHEDULED",
      startsAt: { gte: new Date() },
    },
    orderBy: { startsAt: "asc" },
    include: {
      customer: { select: { id: true, name: true } },
      procedure: { select: { id: true, name: true, price: true } },
    },
  });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
pnpm test -- customers.test
```

Expected: all 3 new tests pass + previous tests still green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers.ts tests/lib/customers.test.ts
git commit -m "$(cat <<'EOF'
feat(customers): add listCustomerUpcomingBookings

Returns SCHEDULED bookings with startsAt >= now for a single customer.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Lib — `listCustomerPastBookings`

**Files:**
- Modify: `src/lib/customers.ts`
- Test: `tests/lib/customers.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `tests/lib/customers.test.ts`:

```typescript
import { listCustomerPastBookings } from "@/lib/customers";

describe("listCustomerPastBookings", () => {
  it("returns bookings with startsAt < now (any status), ordered descending", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const t1 = new Date(Date.now() - 1 * 86400000);
    const t2 = new Date(Date.now() - 2 * 86400000);
    const t3 = new Date(Date.now() - 3 * 86400000);
    await makeBooking(ctx, c.id, proc.id, t3, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, t1, "NO_SHOW");
    await makeBooking(ctx, c.id, proc.id, t2, "CANCELLED");

    const rows = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 20 });
    expect(rows.map((r) => r.startsAt.getTime())).toEqual([
      t1.getTime(),
      t2.getTime(),
      t3.getTime(),
    ]);
  });

  it("respects skip and take", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    for (let i = 1; i <= 5; i++) {
      await makeBooking(
        ctx,
        c.id,
        proc.id,
        new Date(Date.now() - i * 86400000),
        "COMPLETED",
      );
    }

    const page1 = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 2 });
    const page2 = await listCustomerPastBookings(ctx, c.id, { skip: 2, take: 2 });
    expect(page1).toHaveLength(2);
    expect(page2).toHaveLength(2);
    expect(page1.map((r) => r.id)).not.toEqual(page2.map((r) => r.id));
  });

  it("excludes future bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    await makeBooking(ctx, c.id, proc.id, new Date(Date.now() + 86400000), "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, new Date(Date.now() - 86400000), "COMPLETED");

    const rows = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 20 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("COMPLETED");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
pnpm test -- customers.test
```

Expected: 3 new tests fail with `listCustomerPastBookings is not a function`.

- [ ] **Step 3: Implement `listCustomerPastBookings`**

Add to `src/lib/customers.ts`:

```typescript
export async function listCustomerPastBookings(
  ctx: GraphQLContext,
  customerId: string,
  args: { skip: number; take: number },
) {
  return ctx.prisma.booking.findMany({
    where: {
      customerId,
      workspaceId: ctx.workspaceId,
      startsAt: { lt: new Date() },
    },
    orderBy: { startsAt: "desc" },
    skip: args.skip,
    take: args.take,
    include: {
      customer: { select: { id: true, name: true } },
      procedure: { select: { id: true, name: true, price: true } },
    },
  });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
pnpm test -- customers.test
```

Expected: all 3 new tests pass + previous tests still green. Total customers test count: prior + 14 new ≈ 33 in this file.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers.ts tests/lib/customers.test.ts
git commit -m "$(cat <<'EOF'
feat(customers): add listCustomerPastBookings with pagination

Returns bookings with startsAt < now (any status) for a single customer,
ordered descending, supporting skip/take pagination.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: GraphQL — `CustomerStats` type + `Customer.stats` field

**Files:**
- Modify: `src/graphql/types/Customer.ts`

- [ ] **Step 1: Add the `CustomerStats` ref + implementation**

Edit `src/graphql/types/Customer.ts`. After the existing `CustomerRef.implement(...)` block but before `builder.queryField("customers", ...)`, add:

```typescript
import { type CustomerStats, getCustomerStats } from "@/lib/customers";

const CustomerStatsRef = builder.objectRef<CustomerStats>("CustomerStats");
CustomerStatsRef.implement({
  fields: (t) => ({
    totalBookings: t.exposeInt("totalBookings"),
    completedBookings: t.exposeInt("completedBookings"),
    noShowBookings: t.exposeInt("noShowBookings"),
    cancelledBookings: t.exposeInt("cancelledBookings"),
    pastBookingsCount: t.exposeInt("pastBookingsCount"),
    lastVisit: t.field({
      type: "DateTime",
      nullable: true,
      resolve: (s) => s.lastVisit,
    }),
    nextVisit: t.field({
      type: "DateTime",
      nullable: true,
      resolve: (s) => s.nextVisit,
    }),
    totalSpent: t.exposeFloat("totalSpent"),
  }),
});
```

- [ ] **Step 2: Add the `stats` field to `Customer`**

Edit the existing `CustomerRef.implement({ fields: ... })` block. Add a `stats` field at the end of the fields object:

```typescript
CustomerRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    phone: t.exposeString("phone", { nullable: true }),
    notes: t.exposeString("notes", { nullable: true }),
    stats: t.field({
      type: CustomerStatsRef,
      resolve: (c, _a, ctx) => getCustomerStats(ctx, c.id),
    }),
  }),
});
```

- [ ] **Step 3: Run typecheck**

```bash
pnpm typecheck
```

Expected: clean.

- [ ] **Step 4: Smoke-test the GraphQL via the dev server**

```bash
pnpm dev
```

In another terminal, query the GraphQL endpoint (or via the GraphiQL UI at `/api/graphql`). For now just verify the schema introspection lists `Customer.stats` returning `CustomerStats!`. Stop the dev server (Ctrl+C) when done.

- [ ] **Step 5: Commit**

```bash
git add src/graphql/types/Customer.ts
git commit -m "$(cat <<'EOF'
feat(graphql): add Customer.stats field

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: GraphQL — `Customer.upcomingBookings`, `Customer.pastBookings`, `customer(id)` query

**Files:**
- Modify: `src/graphql/types/Customer.ts`

- [ ] **Step 1: Import the booking helpers**

At the top of `src/graphql/types/Customer.ts`:

```typescript
import {
  type CustomerStats,
  getCustomer,
  getCustomerStats,
  listCustomerPastBookings,
  listCustomerUpcomingBookings,
} from "@/lib/customers";
```

- [ ] **Step 2: Export `BookingRef` from `Booking.ts` and import it in `Customer.ts`**

In `src/graphql/types/Booking.ts`, add `export` to the existing `BookingRef` declaration:

```typescript
export const BookingRef = builder.objectRef<BookingWithRelations>("Booking");
```

In `src/graphql/types/Customer.ts`, add to the imports near the top:

```typescript
import { BookingRef } from "./Booking";
```

- [ ] **Step 3: Add `upcomingBookings` and `pastBookings` fields to `Customer`**

Replace the `CustomerRef.implement({ fields: ... })` block (the one you edited in Task 6) with the full version:

```typescript
CustomerRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    phone: t.exposeString("phone", { nullable: true }),
    notes: t.exposeString("notes", { nullable: true }),
    stats: t.field({
      type: CustomerStatsRef,
      resolve: (c, _a, ctx) => getCustomerStats(ctx, c.id),
    }),
    upcomingBookings: t.field({
      type: [BookingRef],
      resolve: (c, _a, ctx) => listCustomerUpcomingBookings(ctx, c.id),
    }),
    pastBookings: t.field({
      type: [BookingRef],
      args: {
        skip: t.arg.int({ required: false, defaultValue: 0 }),
        take: t.arg.int({ required: false, defaultValue: 20 }),
      },
      resolve: (c, args, ctx) =>
        listCustomerPastBookings(ctx, c.id, {
          skip: args.skip ?? 0,
          take: args.take ?? 20,
        }),
    }),
  }),
});
```

- [ ] **Step 4: Add the `customer(id)` query field**

Below the existing `builder.queryField("customers", ...)` block, add:

```typescript
builder.queryField("customer", (t) =>
  t.field({
    type: CustomerRef,
    nullable: true,
    args: {
      id: t.arg.id({ required: true }),
    },
    resolve: (_p, args, ctx) => getCustomer(ctx, String(args.id)),
  }),
);
```

- [ ] **Step 5: Run typecheck and tests**

```bash
pnpm typecheck && pnpm test
```

Expected: clean typecheck, all tests pass.

- [ ] **Step 6: Smoke-test via dev server**

Start `pnpm dev`, sign in, hit `/api/graphql` and run:

```graphql
{
  customer(id: "<some-customer-id>") {
    id
    name
    stats { totalBookings completedBookings totalSpent }
    upcomingBookings { id startsAt }
    pastBookings(skip: 0, take: 5) { id startsAt }
  }
}
```

Expected: customer + nested data returned. Use a real customer id from your seed data. Stop dev server.

- [ ] **Step 7: Commit**

```bash
git add src/graphql/types/Customer.ts
git commit -m "$(cat <<'EOF'
feat(graphql): add Customer.upcomingBookings, pastBookings, and customer(id) query

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Extract shared `<BookingRow>` component

**Files:**
- Create: `src/components/BookingRow.tsx`
- Modify: `src/app/(app)/dashboard/page.tsx`

- [ ] **Step 1: Create `src/components/BookingRow.tsx`**

```typescript
type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type Props = {
  startsAt: string;
  status: BookingStatus;
  procedureName: string;
  customerName?: string;
  todayStr: string;
  testId: string;
};

export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatBookingTime(startsAt: string, todayStr: string): string {
  const d = new Date(startsAt);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (dateStr(d) === todayStr) return time;
  const datePart = d.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${datePart} · ${time}`;
}

export function statusBadgeClass(status: BookingStatus): string {
  switch (status) {
    case "SCHEDULED":  return "bg-blue-100 text-blue-800";
    case "COMPLETED":  return "bg-emerald-100 text-emerald-800";
    case "CANCELLED":  return "bg-gray-100 text-gray-500";
    case "NO_SHOW":    return "bg-red-100 text-red-700";
  }
}

export function statusLabel(status: BookingStatus): string {
  switch (status) {
    case "SCHEDULED": return "Scheduled";
    case "COMPLETED": return "Completed";
    case "CANCELLED": return "Cancelled";
    case "NO_SHOW":   return "No-show";
  }
}

export function BookingRow({
  startsAt,
  status,
  procedureName,
  customerName,
  todayStr,
  testId,
}: Props) {
  return (
    <li
      data-testid={testId}
      className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm"
    >
      <div className="flex items-center gap-4">
        <span className="w-28 font-mono text-xs tabular-nums text-muted-foreground">
          {formatBookingTime(startsAt, todayStr)}
        </span>
        <div>
          {customerName != null && (
            <>
              <span className="font-medium">{customerName}</span>
              <span className="text-muted-foreground"> · </span>
            </>
          )}
          <span className={customerName != null ? "text-muted-foreground" : "font-medium"}>
            {procedureName}
          </span>
        </div>
      </div>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(status)}`}
      >
        {statusLabel(status)}
      </span>
    </li>
  );
}
```

- [ ] **Step 2: Refactor dashboard to use `<BookingRow>`**

Edit `src/app/(app)/dashboard/page.tsx`:

1. Remove the local `dateStr`, `formatBookingTime`, `statusBadgeClass`, `statusLabel` helpers (lines 45–73).
2. Add an import:

```typescript
import { BookingRow, dateStr } from "@/components/BookingRow";
```

3. Replace the `upcomingBookings.map(...)` block in the JSX with:

```tsx
<ul className="space-y-2">
  {upcomingBookings.map((b) => (
    <BookingRow
      key={b.id}
      testId="dashboard-schedule-row"
      startsAt={b.startsAt}
      status={b.status}
      customerName={b.customer.name}
      procedureName={b.procedure.name}
      todayStr={today}
    />
  ))}
</ul>
```

- [ ] **Step 3: Verify typecheck, lint, and tests still pass**

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Expected: clean across the board.

- [ ] **Step 4: Smoke-test the dashboard**

`pnpm dev`, sign in, visit `/dashboard`. Verify the upcoming-bookings list still renders identically. Stop dev server.

- [ ] **Step 5: Commit**

```bash
git add src/components/BookingRow.tsx src/app/\(app\)/dashboard/page.tsx
git commit -m "$(cat <<'EOF'
refactor(dashboard): extract shared BookingRow component

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: Add `deleteCustomerWithResultAction`

The existing `deleteCustomerAction` returns `void` and is wired to the list page's HTML form. The detail page needs an action that returns `ActionResult` so the AlertDialog can display the "customer has bookings" error inline.

**Files:**
- Modify: `src/app/(app)/customers/actions.ts`

- [ ] **Step 1: Add the new action**

Append to `src/app/(app)/customers/actions.ts`:

```typescript
export async function deleteCustomerWithResultAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = String(formData.get("id") ?? "");
    await deleteCustomer(await getActionContext(), id);
    revalidatePath("/customers");
    revalidatePath(`/customers/${id}`);
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}
```

- [ ] **Step 2: Run typecheck**

```bash
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/customers/actions.ts
git commit -m "$(cat <<'EOF'
feat(customers): add deleteCustomerWithResultAction

Returns ActionResult so the detail page can show inline errors when a
customer cannot be deleted (e.g. has bookings).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: `CustomerDetailActions` client component (Edit + Delete)

**Files:**
- Create: `src/app/(app)/customers/[id]/CustomerDetailActions.tsx`

- [ ] **Step 1: Create the directory**

```bash
mkdir -p src/app/\(app\)/customers/\[id\]
```

- [ ] **Step 2: Write the component**

Create `src/app/(app)/customers/[id]/CustomerDetailActions.tsx`:

```typescript
"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CustomerDialog } from "@/components/CustomerDialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type {
  ActionResult,
  createCustomerAction,
  deleteCustomerWithResultAction,
  updateCustomerAction,
} from "@/app/(app)/customers/actions";

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
};

type Props = {
  customer: Customer;
  createAction: typeof createCustomerAction;
  updateAction: typeof updateCustomerAction;
  deleteAction: typeof deleteCustomerWithResultAction;
};

export function CustomerDetailActions({
  customer,
  createAction,
  updateAction,
  deleteAction,
}: Props) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteState, deleteFormAction, deletePending] = useActionState(
    deleteAction,
    null as ActionResult | null,
  );

  useEffect(() => {
    if (deleteState?.ok) {
      router.replace("/customers");
    }
  }, [deleteState, router]);

  const handleEditOpen = useCallback((open: boolean) => setEditOpen(open), []);

  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setEditOpen(true)}
          data-testid="customer-edit-button"
        >
          Edit
        </Button>
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                data-testid="customer-delete-button"
              />
            }
          >
            Delete
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {customer.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently remove this customer. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form action={deleteFormAction}>
              <input type="hidden" name="id" value={customer.id} />
              {deleteState && !deleteState.ok && (
                <p className="mb-3 text-sm text-destructive" data-testid="customer-delete-error">
                  {deleteState.error}
                </p>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <Button type="submit" variant="destructive" disabled={deletePending}>
                  {deletePending ? "Deleting…" : "Delete"}
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <CustomerDialog
        key={customer.id}
        open={editOpen}
        onOpenChange={handleEditOpen}
        customer={customer}
        createAction={createAction}
        updateAction={updateAction}
      />
    </>
  );
}
```

Note: the AlertDialog stays open on error (so the message is visible). It only auto-navigates away on success via the `useEffect`.

- [ ] **Step 3: Verify typecheck**

```bash
pnpm typecheck
```

Expected: clean. Don't run lint yet — the file is unused until the page imports it (Task 11).

- [ ] **Step 4: Commit**

```bash
git add src/app/\(app\)/customers/\[id\]/CustomerDetailActions.tsx
git commit -m "$(cat <<'EOF'
feat(customers): add CustomerDetailActions component

Edit/Delete buttons for the customer detail page; delete shows inline
error in the AlertDialog when the customer has bookings.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 11: `/customers/[id]` server component page

**Files:**
- Create: `src/app/(app)/customers/[id]/page.tsx`

- [ ] **Step 1: Write the page**

Create `src/app/(app)/customers/[id]/page.tsx`:

```typescript
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { BookingRow, dateStr } from "@/components/BookingRow";
import {
  createCustomerAction,
  deleteCustomerWithResultAction,
  updateCustomerAction,
} from "@/app/(app)/customers/actions";
import { CustomerDetailActions } from "./CustomerDetailActions";

type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type BookingItem = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: BookingStatus;
  customer: { id: string; name: string };
  procedure: { id: string; name: string };
};

type CustomerData = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  stats: {
    totalBookings: number;
    completedBookings: number;
    noShowBookings: number;
    cancelledBookings: number;
    pastBookingsCount: number;
    lastVisit: string | null;
    nextVisit: string | null;
    totalSpent: number;
  };
  upcomingBookings: BookingItem[];
  pastBookings: BookingItem[];
};

type Result = { customer: CustomerData | null };

const QUERY = /* GraphQL */ `
  query CustomerDetail($id: ID!, $pastTake: Int!) {
    customer(id: $id) {
      id
      name
      phone
      notes
      stats {
        totalBookings
        completedBookings
        noShowBookings
        cancelledBookings
        pastBookingsCount
        lastVisit
        nextVisit
        totalSpent
      }
      upcomingBookings {
        id
        startsAt
        durationMinutes
        status
        customer { id name }
        procedure { id name }
      }
      pastBookings(skip: 0, take: $pastTake) {
        id
        startsAt
        durationMinutes
        status
        customer { id name }
        procedure { id name }
      }
    }
  }
`;

const PAST_PAGE_SIZE = 20;

function parsePastTake(raw: string | string[] | undefined): number {
  if (typeof raw !== "string") return PAST_PAGE_SIZE;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return PAST_PAGE_SIZE;
  return n;
}

function formatVisitDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const currencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type RouteParams = Promise<{ id: string }>;

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const pastTake = parsePastTake(sp.past);

  const client = await serverGraphQLClient();
  const data = await client.request<Result>(QUERY, { id, pastTake });

  if (!data.customer) notFound();

  const c = data.customer;
  const today = dateStr(new Date());
  const noShowsAndCancelled = c.stats.noShowBookings + c.stats.cancelledBookings;
  const hasMorePast = c.stats.pastBookingsCount > c.pastBookings.length;
  const nextPastTake = pastTake + PAST_PAGE_SIZE;

  return (
    <section className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <Link
          href="/customers"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Customers
        </Link>
        <CustomerDetailActions
          customer={{ id: c.id, name: c.name, phone: c.phone, notes: c.notes }}
          createAction={createCustomerAction}
          updateAction={updateCustomerAction}
          deleteAction={deleteCustomerWithResultAction}
        />
      </div>

      <div data-testid="customer-overview" className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold">{c.name}</h1>
            {c.phone && (
              <p className="text-sm text-muted-foreground">{c.phone}</p>
            )}
            {c.notes && (
              <p className="mt-2 whitespace-pre-wrap text-sm">{c.notes}</p>
            )}
          </div>
          <Link
            href={`/calendar?customer=${c.id}`}
            data-testid="customer-add-booking"
            className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            + Add booking
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-total">
          <p className="text-xs text-muted-foreground">Total bookings</p>
          <p className="mt-1 text-2xl font-bold">{c.stats.totalBookings}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-completed">
          <p className="text-xs text-muted-foreground">Completed</p>
          <p className="mt-1 text-2xl font-bold">{c.stats.completedBookings}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-noshows">
          <p className="text-xs text-muted-foreground">No-shows / cancelled</p>
          <p className="mt-1 text-2xl font-bold">{noShowsAndCancelled}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-visits">
          <p className="text-xs text-muted-foreground">Visits</p>
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">Last:</span>{" "}
            <span className="font-medium">{formatVisitDate(c.stats.lastVisit)}</span>
          </p>
          <p className="text-sm">
            <span className="text-muted-foreground">Next:</span>{" "}
            <span className="font-medium">{formatVisitDate(c.stats.nextVisit)}</span>
          </p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-spent">
          <p className="text-xs text-muted-foreground">Total spent</p>
          <p className="mt-1 text-2xl font-bold">
            {currencyFmt.format(c.stats.totalSpent)}
          </p>
        </div>
      </div>

      <div>
        <h2 className="mb-3 font-medium">Upcoming ({c.upcomingBookings.length})</h2>
        {c.upcomingBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No upcoming bookings.
          </p>
        ) : (
          <ul className="space-y-2">
            {c.upcomingBookings.map((b) => (
              <BookingRow
                key={b.id}
                testId="customer-upcoming-row"
                startsAt={b.startsAt}
                status={b.status}
                procedureName={b.procedure.name}
                todayStr={today}
              />
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-medium">Past ({c.stats.pastBookingsCount})</h2>
        {c.pastBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No past bookings.
          </p>
        ) : (
          <>
            <ul className="space-y-2">
              {c.pastBookings.map((b) => (
                <BookingRow
                  key={b.id}
                  testId="customer-past-row"
                  startsAt={b.startsAt}
                  status={b.status}
                  procedureName={b.procedure.name}
                  todayStr={today}
                />
              ))}
            </ul>
            {hasMorePast && (
              <div className="mt-3 text-center">
                <Link
                  href={`/customers/${c.id}?past=${nextPastTake}`}
                  data-testid="customer-show-more"
                  className="text-sm text-muted-foreground hover:underline"
                >
                  Show {PAST_PAGE_SIZE} more
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Run typecheck and lint**

```bash
pnpm typecheck && pnpm lint
```

Expected: clean.

- [ ] **Step 3: Smoke-test the page**

```bash
pnpm dev
```

Sign in. Visit `/customers/<some-real-id>` — should render with stats, lists, etc. Visit `/customers/non-existent-id` — should show Next.js 404 page. Click "+ Add booking" — should land on `/calendar?customer=<id>` (no preselect yet — that's Task 13). Click "Edit" — dialog opens. Click "Delete" on a customer with bookings — error appears in dialog. Click "Delete" on a customer without bookings — redirects to `/customers`. Stop dev server.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(app\)/customers/\[id\]/page.tsx
git commit -m "$(cat <<'EOF'
feat(customers): add /customers/[id] detail page

Renders customer overview, lifetime stats, and split upcoming/past
booking lists with server-side pagination via ?past=N.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 12: Wire `/customers` list rows to detail page

**Files:**
- Modify: `src/app/(app)/customers/CustomersList.tsx`

- [ ] **Step 1: Add a Link import**

At the top of `src/app/(app)/customers/CustomersList.tsx`:

```typescript
import Link from "next/link";
```

- [ ] **Step 2: Wrap the name+phone block in a Link**

Replace the existing `<div className="flex flex-1 items-center gap-4">...</div>` (around lines 71–78) with:

```tsx
<Link
  href={`/customers/${c.id}`}
  className="flex flex-1 items-center gap-4 hover:underline"
  data-testid="customer-row-link"
>
  <span className="font-medium" data-testid="customer-name">
    {c.name}
  </span>
  <span className="text-sm text-muted-foreground" data-testid="customer-phone">
    {c.phone ?? "—"}
  </span>
</Link>
```

The Edit/Delete buttons remain in the sibling `<div className="flex shrink-0 items-center gap-1">` so they stay clickable independently. (Buttons in a sibling element naturally don't trigger the Link — no `stopPropagation` needed.)

- [ ] **Step 3: Verify typecheck and lint**

```bash
pnpm typecheck && pnpm lint
```

Expected: clean.

- [ ] **Step 4: Smoke-test**

`pnpm dev`. Visit `/customers`. Click a customer's name → should land on `/customers/[id]`. Click Edit → dialog opens (does NOT navigate). Click Delete → AlertDialog opens. Stop dev server.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/customers/CustomersList.tsx
git commit -m "$(cat <<'EOF'
feat(customers): link list rows to detail page

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 13: Calendar reads `?customer=<id>` and pre-selects in new-booking dialog

**Files:**
- Modify: `src/app/(app)/calendar/page.tsx`
- Modify: `src/app/(app)/calendar/CalendarClient.tsx`

- [ ] **Step 1: Read the param in `calendar/page.tsx` and pass it down**

Edit `src/app/(app)/calendar/page.tsx`. In the `CalendarPage` component, after `const date = ...`, add:

```typescript
const customerRaw = params.customer;
const initialCustomerId = typeof customerRaw === "string" ? customerRaw : null;
```

Pass `initialCustomerId` as a prop to `<CalendarClient>` in BOTH render branches (the empty-data and the data branch):

```tsx
<CalendarClient
  date={date}
  tz={tz}
  bookings={data.bookings}
  customers={data.customers}
  procedures={data.procedures}
  createAction={createBookingAction}
  updateAction={updateBookingAction}
  deleteAction={deleteBookingAction}
  initialCustomerId={initialCustomerId}
/>
```

(And the same prop on the empty branch where `bookings={[]}`.)

- [ ] **Step 2: Add the prop to `CalendarClient` and open the dialog on mount**

Edit `src/app/(app)/calendar/CalendarClient.tsx`. Update the `Props` type:

```typescript
type Props = {
  date: string | null;
  tz: string;
  bookings: BookingRow[];
  customers: { id: string; name: string }[];
  procedures: { id: string; name: string }[];
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  deleteAction: typeof deleteBookingAction;
  initialCustomerId: string | null;
};
```

Destructure `initialCustomerId` in the function signature. Then add a one-shot effect: if `initialCustomerId` is set on mount, open the new-booking dialog with that customer pre-selected.

In `src/components/BookingDialog.tsx`:

1. Add `prefillCustomerId: string | null;` to the `Props` type (around line 39, after `prefillStartsAt`).
2. Destructure `prefillCustomerId` in the function signature (around line 79, after `prefillStartsAt`).
3. Change the customer `<select>`'s `defaultValue` (line 158) from:

```tsx
defaultValue={booking?.customer.id ?? ""}
```

to:

```tsx
defaultValue={booking?.customer.id ?? prefillCustomerId ?? ""}
```

The select still has its placeholder `<option value="" disabled>` so passing a non-matching ID would leave nothing selected — but since we're passing an ID that came directly from a `customers` list query, it should always match.

In `CalendarClient.tsx`, add:

```typescript
const [prefillCustomerId, setPrefillCustomerId] = useState<string | null>(null);

useEffect(() => {
  if (initialCustomerId && !dialogOpen && !editing) {
    setPrefillCustomerId(initialCustomerId);
    setEditing(null);
    setPrefillStartsAt(null);
    setDialogOpen(true);
  }
  // We only want to fire this once on mount when initialCustomerId is present.
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [initialCustomerId]);
```

Pass to `<BookingDialog>`:

```tsx
<BookingDialog
  key={editing?.id ?? "new"}
  open={dialogOpen}
  onOpenChange={handleOpenChange}
  booking={editing}
  prefillStartsAt={prefillStartsAt}
  prefillCustomerId={prefillCustomerId}
  customers={customers}
  procedures={procedures}
  createAction={createAction}
  updateAction={updateAction}
  deleteAction={deleteAction}
  createCustomerAction={createCustomerAction}
  createProcedureAction={createProcedureAction}
/>
```

In `handleOpenChange`, also reset `prefillCustomerId`:

```typescript
const handleOpenChange = useCallback((open: boolean) => {
  setDialogOpen(open);
  if (!open) {
    setEditing(null);
    setPrefillStartsAt(null);
    setPrefillCustomerId(null);
  }
}, []);
```

- [ ] **Step 3: Verify typecheck and lint**

```bash
pnpm typecheck && pnpm lint
```

Expected: clean. If lint fails on the `eslint-disable-next-line` comment, use the project's preferred form (the comment shown is standard Next.js).

- [ ] **Step 4: Smoke-test**

`pnpm dev`. From a customer detail page, click "+ Add booking". Should land on `/calendar?customer=<id>` AND the new-booking dialog should open with that customer already selected. Cancel the dialog — confirm subsequent "Add booking" clicks open with no preselection. Stop dev server.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/calendar/page.tsx src/app/\(app\)/calendar/CalendarClient.tsx src/components/BookingDialog.tsx
git commit -m "$(cat <<'EOF'
feat(calendar): pre-select customer when ?customer=<id> is present

Allows the customer detail page to deep-link into a new-booking flow
with the customer already selected.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 14: Final verification + finishing the branch

**Files:** none

- [ ] **Step 1: Full verification**

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Expected:
- typecheck: clean
- lint: clean
- test: 71 baseline + 17 new (3 from Task 2 + 8 from Task 3 + 3 from Task 4 + 3 from Task 5). All passing.
- build: succeeds

- [ ] **Step 2: Manual smoke test (full flow)**

`pnpm dev`. Sign in. Walk the flow end-to-end:

1. From `/dashboard`, verify upcoming bookings render via the shared `<BookingRow>` (no visual regression)
2. Click "Customers" in side nav → `/customers` lists customers with rows linkable
3. Click a customer's name → `/customers/[id]` loads
4. Verify stats: total / completed / no-shows-cancelled / last+next visit / total spent — match expectations against your seed data
5. Verify "Upcoming (N)" section shows the right bookings; "Past (N)" shows the right bookings
6. Click "Show 20 more" if more past bookings exist → URL becomes `?past=40`, more rows render
7. Click "+ Add booking" → `/calendar?customer=<id>`, new-booking dialog opens with the customer pre-selected
8. Click "Edit" → CustomerDialog opens; change name; save; page re-renders with new name
9. Click "Delete" on this customer (which now has bookings) → "customer has bookings" error in AlertDialog footer; dialog stays open
10. Visit `/customers/non-existent-id` → 404 page

Stop dev server.

- [ ] **Step 3: Push the branch**

```bash
git push -u origin feature/customer-detail
```

- [ ] **Step 4: Hand off using the finishing-a-development-branch skill**

Invoke the `superpowers:finishing-a-development-branch` skill — it'll present the merge / PR / keep / discard options. The recommended path is "Merge back to main locally" (to match this project's workflow on prior features), but offer the choice to the user.

---

## Summary of expected deltas

- New files: 3 (BookingRow.tsx, [id]/page.tsx, [id]/CustomerDetailActions.tsx)
- Modified files: 8 (Booking.ts, Customer.ts, customers.ts lib, customers.test.ts, dashboard/page.tsx, customers/CustomersList.tsx, customers/actions.ts, calendar/page.tsx, calendar/CalendarClient.tsx, BookingDialog.tsx)
- New tests: 17 it() blocks across 4 describe() blocks
- New GraphQL surface: `customer(id)` query, `Customer.{stats, upcomingBookings, pastBookings}` fields, `CustomerStats` type, `BookingProcedureSummary.price` field
- No Prisma migration, no new dependencies
