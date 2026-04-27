# Customer Detail Page

**Status:** Draft
**Date:** 2026-04-27
**Scope:** Single sub-project — no decomposition needed.

---

## Context

The `/customers` list page only shows name + phone with inline edit/delete. There's no way to drill into a single customer to see their booking history, upcoming appointments, or any cumulative stats. This spec adds a customer detail page at `/customers/[id]` with overview, stats, and split past/future bookings — turning the customer record into a "command center" for that customer's relationship.

---

## Goals

- One-click drill-in from the customer list
- See past + future bookings for a single customer in chronological context
- See lifetime stats (visit counts, no-shows, total spent, last/next visit)
- Edit, delete, or quick-add a booking from the same page
- Scale to customers with hundreds of bookings without slow page loads

---

## Non-goals

- Editing bookings inline on this page (that stays on `/calendar`)
- Customer search/filtering on the list page
- Customer notes editor with rich text (existing plain textarea is fine)
- Customer photos / avatars
- Aggregations across customers (per-customer view only)

---

## Architecture overview

```
                   ┌──────────────────────────┐
  /customers       │  /customers/[id]         │
  list page        │  page.tsx                │
  (Link →)         │  (server component)      │
                   │                          │
                   │  serverGraphQLClient()   │
                   │           │              │
                   └───────────┼──────────────┘
                               ▼
                   ┌──────────────────────────┐
                   │  GraphQL: customer(id)   │
                   │   ├─ stats               │
                   │   ├─ upcomingBookings    │
                   │   └─ pastBookings(skip,  │
                   │       take)              │
                   └───────────┬──────────────┘
                               ▼
                   ┌──────────────────────────┐
                   │  src/lib/customers.ts    │
                   │   ├─ getCustomer         │
                   │   ├─ getCustomerStats    │
                   │   ├─ listCustomer        │
                   │   │     UpcomingBookings │
                   │   └─ listCustomer        │
                   │         PastBookings     │
                   └──────────────────────────┘
```

**Single GraphQL request per page load.** All data fetched in one round trip via `Customer` field selections. URL query param `?past=N` controls past-bookings page size (default 20).

---

## Schema & GraphQL changes

### Prisma schema

**No changes.** All required fields already exist (`Booking.customerId`, `Booking.status`, `Booking.startsAt`, `Procedure.price`).

### GraphQL — `src/graphql/types/Customer.ts`

Add a new `CustomerStats` type:

```ts
type CustomerStats {
  totalBookings: Int!
  completedBookings: Int!
  noShowBookings: Int!
  cancelledBookings: Int!
  pastBookingsCount: Int!      # count of bookings with startsAt < now (any status), used for "Past (N)" heading + pagination
  lastVisit: DateTime          # nullable: null when never visited
  nextVisit: DateTime          # nullable: null when no upcoming
  totalSpent: Float!           # sum of procedure.price for COMPLETED bookings; 0 if none
}
```

`pastBookingsCount` is included explicitly so the "Past (N)" heading and "Show more" logic don't have to derive it (`totalBookings - upcomingBookings.length` would miscount the rare edge case of COMPLETED bookings with `startsAt >= now`).

Extend the existing `Customer` type with three new fields:

```ts
extend type Customer {
  stats: CustomerStats!
  upcomingBookings: [Booking!]!                          # all SCHEDULED with startsAt >= now
  pastBookings(skip: Int = 0, take: Int = 20): [Booking!]!   # any status, startsAt < now
}
```

Add a single-customer query:

```ts
extend type Query {
  customer(id: ID!): Customer    # null if not found in workspace
}
```

### GraphQL — `src/graphql/types/Booking.ts`

Add `price` to the embedded procedure shape:

```ts
type BookingProcedureSummary {
  id: ID!
  name: String!
  price: Float          # nullable; existing procedure.price is Decimal?
}
```

Resolver: same `(p) => p.price != null ? p.price.toNumber() : null` pattern as the standalone Procedure type.

---

## Lib functions

All in `src/lib/customers.ts` (new), workspace-scoped via `ctx.workspaceId` (same pattern as existing functions).

### `getCustomer(ctx, id): Promise<Customer | null>`

```ts
ctx.prisma.customer.findFirst({
  where: { id, workspaceId: ctx.workspaceId },
});
```

Returns `null` on miss; the GraphQL resolver returns the same null.

### `getCustomerStats(ctx, customerId): Promise<CustomerStats>`

Runs five Prisma calls in parallel:

```ts
const now = new Date();
const [statusCounts, pastCount, lastVisitAgg, nextVisitAgg, completedRows] =
  await Promise.all([
    ctx.prisma.booking.groupBy({
      by: ['status'],
      where: { customerId, workspaceId: ctx.workspaceId },
      _count: true,
    }),
    ctx.prisma.booking.count({
      where: { customerId, workspaceId: ctx.workspaceId, startsAt: { lt: now } },
    }),
    ctx.prisma.booking.aggregate({
      where: { customerId, workspaceId: ctx.workspaceId, status: 'COMPLETED' },
      _max: { startsAt: true },
    }),
    ctx.prisma.booking.aggregate({
      where: {
        customerId,
        workspaceId: ctx.workspaceId,
        status: 'SCHEDULED',
        startsAt: { gte: now },
      },
      _min: { startsAt: true },
    }),
    ctx.prisma.booking.findMany({
      where: { customerId, workspaceId: ctx.workspaceId, status: 'COMPLETED' },
      select: { procedure: { select: { price: true } } },
    }),
  ]);
```

Then in JS:
- Sum status counts into `totalBookings`, `completedBookings`, `noShowBookings`, `cancelledBookings`
- `pastBookingsCount = pastCount`
- `lastVisit = lastVisitAgg._max.startsAt` (Date | null)
- `nextVisit = nextVisitAgg._min.startsAt` (Date | null)
- `totalSpent = completedRows.reduce((s, r) => s + (r.procedure.price?.toNumber() ?? 0), 0)`

(Prisma cannot aggregate `_sum` across a relation join, so the COMPLETED-bookings sum is computed in JS. Even for a customer with thousands of completed bookings the row payload is tiny — `{ procedure: { price } }` only.)

### `listCustomerUpcomingBookings(ctx, customerId): Promise<BookingWithRelations[]>`

```ts
ctx.prisma.booking.findMany({
  where: {
    customerId,
    workspaceId: ctx.workspaceId,
    status: 'SCHEDULED',
    startsAt: { gte: new Date() },
  },
  orderBy: { startsAt: 'asc' },
  include: {
    customer: { select: { id: true, name: true } },
    procedure: { select: { id: true, name: true, price: true } },
  },
});
```

### `listCustomerPastBookings(ctx, customerId, { skip, take }): Promise<BookingWithRelations[]>`

```ts
ctx.prisma.booking.findMany({
  where: {
    customerId,
    workspaceId: ctx.workspaceId,
    startsAt: { lt: new Date() },
  },
  orderBy: { startsAt: 'desc' },
  skip,
  take,
  include: {
    customer: { select: { id: true, name: true } },
    procedure: { select: { id: true, name: true, price: true } },
  },
});
```

Past = "any booking with `startsAt < now`", regardless of status (so cancelled/no-shows still appear in history).

---

## UI

### Route

`src/app/(app)/customers/[id]/page.tsx` — server component, first dynamic route in the app.

### URL

- Path: `/customers/<id>`
- Query: `?past=N` controls how many past bookings to render (default 20). "Show more" button bumps `N` by 20.

### 404

If `customer(id)` returns `null` (customer doesn't exist in workspace), call `notFound()` from `next/navigation` → Next.js 404 page.

### Layout (full screen, max-w-4xl)

```
┌─────────────────────────────────────────────────────────┐
│ ← Customers                       [Edit]  [Delete]      │
│                                                         │
│ Jane Doe                                                │
│ +1 555 1234                            [+ Add booking]  │
│ Notes: Prefers afternoon slots…                         │
├─────────────────────────────────────────────────────────┤
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────────┐ ┌────────────┐  │
│ │  17  │ │  14  │ │  3   │ │ Last:    │ │ Spent:     │  │
│ │Total │ │ Done │ │No-shw│ │ Apr 24   │ │ $1,240     │  │
│ └──────┘ └──────┘ └──────┘ │ Next:    │ └────────────┘  │
│                            │ May 02   │                 │
│                            └──────────┘                 │
├─────────────────────────────────────────────────────────┤
│ Upcoming (3)                                            │
│  Apr 28 · 09:00   Haircut          SCHEDULED            │
│  May 02 · 14:00   Coloring         SCHEDULED            │
│  …                                                      │
├─────────────────────────────────────────────────────────┤
│ Past (47)                                               │
│  Apr 24 · 10:00   Haircut          COMPLETED            │
│  Apr 18 · 14:00   Coloring         COMPLETED            │
│  …(20 rows)                                             │
│         [ Show 20 more ]    →  ?past=40                 │
└─────────────────────────────────────────────────────────┘
```

### Sections

**Top bar.** Back link to `/customers`, Edit button (opens `CustomerDialog` in edit mode), Delete button (opens AlertDialog confirmation).

**Customer header.** `<h1>` name, phone, notes (multi-line, wrap). Notes section is hidden if empty. "+ Add booking" button on the right links to `/calendar?customer=<id>`.

**Stats grid.** `grid-cols-2 sm:grid-cols-3 lg:grid-cols-5`, stacks on mobile. Five cards:
1. Total bookings
2. Completed
3. No-shows / cancellations *(combined: `noShowBookings + cancelledBookings`)*
4. Last / Next visit *(two lines: `Last: Apr 24` / `Next: May 02`; either can show "—" when null)*
5. Total spent *(formatted via `Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })`, e.g. `$1,240`. Locale/currency hardcoded to USD for now — internationalisation is a future concern.)*

**Upcoming bookings section.** Heading `Upcoming (N)` where `N = upcomingBookings.length`. Each row uses the new shared `<BookingRow>` component. Empty state: "No upcoming bookings."

**Past bookings section.** Heading `Past (N)` where `N = stats.pastBookingsCount`. Renders `pastBookings`. If `pastBookingsCount > pastBookings.length`, render a "Show 20 more" link to `?past=<current+20>`. Empty state: "No past bookings."

### Booking row component

**New file**: `src/components/BookingRow.tsx`

```tsx
type Props = {
  startsAt: string;
  status: BookingStatus;
  customerName?: string;       // omitted on customer detail page
  procedureName: string;
  todayStr: string;
  testId: string;
};
```

Renders: time label (using `formatBookingTime`) | optional customer name + procedure name | status pill (using `statusBadgeClass`).

**Refactor**: promote `formatBookingTime`, `statusBadgeClass`, `statusLabel` from `dashboard/page.tsx` into `src/components/BookingRow.tsx` (or co-located helpers). Update dashboard to use `<BookingRow>`. Customer detail page passes `customerName={undefined}` so the row shows just `time · procedure · status`.

### Edit / delete

**Edit.** A small client component `CustomerDetailActions.tsx` wraps the existing `CustomerDialog` (already used by `/customers` list). Click → dialog opens pre-filled with this customer's values. On save, the existing `updateCustomerAction` runs and `revalidatePath('/customers/[id]')` keeps the page fresh.

**Delete.** Same component renders an AlertDialog. Click confirm → calls existing `deleteCustomerAction(id)`. On success, `router.replace('/customers')`. On `ValidationError` ("customer has bookings"), show the error in the AlertDialog footer (don't navigate).

### + Add booking

Links to `/calendar?customer=<id>`. Small change to calendar page: read the `customer` query param and pass the matching customer ID as an initial value to the new-booking dialog. Existing booking dialog already accepts a customer; just needs the new param wired in (~5 lines).

### Linking from /customers list

In `src/app/(app)/customers/CustomersList.tsx`:
- Wrap each row's name+phone block in `<Link href={\`/customers/${id}\`}>`
- Edit/Delete buttons stay; add `onClick` `e.stopPropagation()` so they don't trigger navigation
- Hover style: subtle background change to signal clickability

---

## `data-testid`s

| testId | Element |
|---|---|
| `customer-overview` | Top header card |
| `customer-stat-total` | Total bookings stat |
| `customer-stat-completed` | Completed stat |
| `customer-stat-noshows` | No-show + cancelled stat |
| `customer-stat-visits` | Last/Next visit stat |
| `customer-stat-spent` | Total spent stat |
| `customer-upcoming-row` | Each upcoming booking row |
| `customer-past-row` | Each past booking row |
| `customer-show-more` | "Show 20 more" link |
| `customer-edit-button` | Edit button |
| `customer-delete-button` | Delete button |
| `customer-add-booking` | "+ Add booking" button |

---

## Error handling

| Case | Behaviour |
|---|---|
| Customer ID not found in workspace | `notFound()` → 404 page |
| Customer ID belongs to different workspace | Same as above (workspace scoping in Prisma queries) |
| `?past=N` is non-numeric / negative | Coerce to default 20 |
| Delete fails because customer has bookings | `ValidationError` shown in AlertDialog footer; no nav |
| GraphQL request fails | Error bubbles up to Next.js error boundary (existing pattern) |

---

## Testing

### Unit tests (Vitest) — `tests/lib/customers.test.ts`

Add tests for the four new lib functions, scoped to a workspace:

- `getCustomer`: returns customer; returns `null` when ID not in workspace
- `getCustomerStats`:
  - All-zero state (no bookings)
  - With mix of SCHEDULED, COMPLETED, NO_SHOW, CANCELLED → correct counts
  - `pastBookingsCount` = count where startsAt < now (any status)
  - `lastVisit` = max startsAt of COMPLETED; `null` when none
  - `nextVisit` = min startsAt of SCHEDULED in future; `null` when none
  - `totalSpent` = sum of procedure.price for COMPLETED bookings; skips null prices
- `listCustomerUpcomingBookings`: returns SCHEDULED with startsAt ≥ now, ordered asc; excludes past SCHEDULED; excludes other statuses
- `listCustomerPastBookings`: returns startsAt < now (any status), ordered desc, respects skip/take

Expected new test count: ~6 cases.

### E2E (Playwright) — optional follow-up

A single happy-path test: sign in → click customer in list → detail page renders with stats → click "Show more" → more rows appear → click Edit → update name → see updated name. Not blocking for this spec; can be added in a follow-up.

---

## Verification

- `pnpm typecheck` — clean
- `pnpm lint` — clean
- `pnpm test` — existing 71 + ~6 new = 77 passing
- `pnpm build` — succeeds
- Manual smoke:
  - From `/customers`, click a customer row → lands on `/customers/<id>`
  - Stats row shows correct numbers (verify against test fixtures)
  - Upcoming + past lists split correctly
  - "Show 20 more" reveals next page
  - "+ Add booking" opens calendar with customer pre-selected
  - Edit dialog updates name/phone/notes
  - Delete on customer with bookings → error in dialog
  - Delete on customer without bookings → redirect to `/customers`
  - 404 page shown for `/customers/nonexistent-id`

---

## Files touched

| File | Change |
|---|---|
| `src/graphql/types/Customer.ts` | Add `customer(id)` query, `stats`, `upcomingBookings`, `pastBookings` fields, `CustomerStats` type |
| `src/graphql/types/Booking.ts` | Add `price` to `BookingProcedureSummary` |
| `src/lib/customers.ts` | Add `getCustomer`, `getCustomerStats`, `listCustomerUpcomingBookings`, `listCustomerPastBookings` |
| `src/app/(app)/customers/[id]/page.tsx` | **New** — server component |
| `src/app/(app)/customers/[id]/CustomerDetailActions.tsx` | **New** — Edit/Delete client component |
| `src/components/BookingRow.tsx` | **New** — shared row component |
| `src/app/(app)/dashboard/page.tsx` | Refactor to use `<BookingRow>` |
| `src/app/(app)/customers/CustomersList.tsx` | Wrap rows in `<Link>` to detail page |
| `src/app/(app)/calendar/...` | Read `?customer=<id>` param, pre-select in new-booking dialog |
| `tests/lib/customers.test.ts` | Add ~6 tests for new lib functions |

No Prisma migration. No new dependencies.
