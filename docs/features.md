# Features

Behavior detail for each user-facing area, with pointers to the
implementation files.

## Sign-in

Route: `/sign-in` (in the `(auth)` route group; public).

- Single "Continue with Google" button.
- Already-signed-in visit redirects to `/dashboard`.
- Click → Google OAuth → `/api/auth/callback/google` → on first login
  the workspace gets provisioned → redirect to `/dashboard`.

Files:

- `src/app/(auth)/sign-in/page.tsx`
- `src/components/SignInButton.tsx` (`"use client"`, calls `signIn("google", { callbackUrl: "/dashboard" })`)

See [auth.md](./auth.md) for the full flow.

## App shell (every authenticated route)

Layout: `src/app/(app)/layout.tsx`. It's the **single auth guard** —
calls `auth()`, redirects to `/sign-in` on no session, then issues one
GraphQL query (`me { name image } currentWorkspace { name }`) and
renders the shell.

`AppShell` (`src/components/AppShell.tsx`):

- **Top header** — workspace name + avatar dropdown with "Sign out"
  (which is itself a server action).
- **Bottom tab bar** (mobile, `< md`) — Calendar / Customers /
  Procedures.
- **Side nav** (desktop, `≥ md`) — same destinations, vertical layout.
- The active tab is highlighted via `usePathname()`.

The `Dashboard` route is intentionally *not* on the tab bar — it's the
landing page after sign-in but isn't a primary navigation destination.

## Dashboard

Route: `/dashboard`.

Server component, fetches dashboard queries in parallel:

- Today's active bookings count (status `SCHEDULED | COMPLETED`).
- This-week's active bookings count.
- Customer count.
- Next 5 upcoming bookings (next 30 days).
- Last 10 past bookings (previous year, `startsAt < now`, all statuses).

Renders a stat-card grid (3 cards), an "Upcoming bookings" list, and a
compact "Past bookings" list. Both booking lists use the shared `BookingRow`
component. "Add booking" jumps to `/calendar`.

Files:

- `src/app/(app)/dashboard/page.tsx`
- `src/components/BookingRow.tsx` (shared with the customer detail page)

## Calendar

Route: `/calendar?date=YYYY-MM-DD&customer=<id>`.

The hardest feature in the app. See
`docs/superpowers/specs/2026-04-26-calendar-bookings-design.md` for the
full design rationale.

### Page (server component)

- Reads `?date=` (or, if absent, lets the client compute "today" in
  browser TZ and push the URL).
- Reads `?customer=` to optionally pre-select a customer in the
  new-booking dialog (used by the "Add booking" button on the customer
  detail page).
- Reads `tz` cookie (set by the client on first load).
- Computes the UTC day-window via `dayWindowInTz`.
- Issues **one** GraphQL request that fetches:
  - Today's bookings (with embedded customer + ordered procedure summaries).
  - All customers (`{ id name }` for the dropdown).
  - All procedures (`{ id name }` for the dropdown).
- Renders `<CalendarClient ... />` with the data and the three server
  actions as props.

### `CalendarClient` (client wrapper)

- Day-nav: `Prev / Today / Next` buttons; the date label opens a native
  date picker.
- "Add booking" button (top right).
- Renders the `DayTimeline` and the `BookingDialog`.
- Owns dialog state: `editing` row, `prefillStartsAt` (from empty-slot
  taps), open/close.

### `DayTimeline`

- Vertical timeline 08:00–22:00 (hardcoded — will become workspace
  configurable).
- Active bookings (`SCHEDULED | COMPLETED`) render as colored blocks
  positioned by `startsAt` and sized by `durationMinutes`.
- Cancelled / no-show bookings render as thin strikethrough strips and
  are excluded from conflict detection.
- Empty regions are tappable and open the dialog with
  `prefillStartsAt = roundedToNearest15Min(tappedTime)`.

### `BookingDialog`

`useActionState`-driven, same pattern as `CustomerDialog` and
`ProcedureDialog`:

- Customer dropdown with **inline `+ New customer`** affordance: toggles
  a small mini-form that calls `createCustomerAction`; on success
  `router.refresh()` and the new customer is auto-selected.
- Procedure repeat rows — each row is a procedure dropdown, with add /
  remove controls. The same procedure may be selected more than once in
  one booking. Inline `+ New procedure` is still available.
- Datetime + duration + status (edit mode only) + notes.
- **Conflict banner**: if `state.ok === true && state.conflicts.length`,
  shows a yellow "Overlaps with: …" banner. The booking is *already
  saved*; the banner is informational. Closing the dialog or hitting
  "Save anyway" (re-submit) dismisses it.

### Files

```
src/app/(app)/calendar/
  page.tsx              # server: parses params, fetches, renders shell
  actions.ts            # createBookingAction, updateBookingAction, deleteBookingAction
  CalendarClient.tsx    # client: dialog state owner + day nav
  DayTimeline.tsx       # client: vertical timeline
src/components/
  BookingDialog.tsx
  DeleteBookingButton.tsx
  booking/
    ConflictBanner.tsx
    InlineCreatePanel.tsx
src/lib/bookings.ts     # listBookings, createBooking, updateBooking, deleteBooking, detectConflicts
src/graphql/types/Booking.ts
```

## Customers

### List page

Route: `/customers`.

Server component fetches `customers { id name phone notes }`. Renders
`CustomersList`:

- Each row links to `/customers/<id>` (whole row clickable).
- Edit / Delete buttons on each row (`stopPropagation` so they don't
  trigger navigation).
- "Add customer" button at the top opens `CustomerDialog` in create
  mode.

Sort is **case-insensitive** (`localeCompare(..., { sensitivity: "base" })`)
done in JS — Postgres `ORDER BY` is byte-order which puts uppercase
before lowercase ("Charlie" before "alice").

### Detail page

Route: `/customers/[id]?past=N`.

The "command center" for one customer. One GraphQL request fetches:

- Customer fields (name, phone, notes).
- `stats` (total / completed / no-show / cancelled bookings,
  `pastBookingsCount`, `lastVisit`, `nextVisit`, `totalSpent`).
- `upcomingBookings` (status `SCHEDULED`, future).
- `pastBookings(skip: 0, take: N)` (any status, past).

Layout:

- Header card: name + phone + notes + "+ Add booking" link to
  `/calendar?customer=<id>`.
- Stats grid (5 cards): total, completed, no-shows + cancellations,
  last/next visit, total spent.
- Upcoming list.
- Past list with "Show 20 more" pagination via `?past=N`.

`pastBookingsCount` is exposed explicitly because
`totalBookings - upcomingBookings.length` would miscount the (rare)
edge case of a `COMPLETED` booking with `startsAt >= now`.

Edit / Delete are wrapped in `CustomerDetailActions` (a small client
component). Delete uses the `deleteCustomerWithResultAction` shape so
"Customer has bookings" surfaces in the AlertDialog footer rather than
crashing the route.

The `pastBookings(take: …)` arg is capped at 200 server-side
(`Math.min(args.take ?? 20, 200)`) so a malicious URL can't fetch the
entire history. The page route also caps its own `parsePastTake` at
200.

### Files

```
src/app/(app)/customers/
  page.tsx               # list (server)
  CustomersList.tsx      # client
  actions.ts             # createCustomerAction, updateCustomerAction, deleteCustomerAction, deleteCustomerWithResultAction
  [id]/
    page.tsx             # detail (server)
    CustomerDetailActions.tsx
src/components/
  CustomerDialog.tsx
  DeleteCustomerButton.tsx
src/lib/customers.ts
src/graphql/types/Customer.ts
```

## Procedures

Route: `/procedures`.

Simple CRUD. Server component fetches `procedures { id name price }`,
renders `ProceduresList` with inline-edit dialog.

Procedure prices are `Decimal(10,2)` in Postgres; the GraphQL `price`
field is `Float?` (the type module calls `.toNumber()` on the way out).
Visible prices are formatted as UAH in the UI; the stored value is still
just the numeric amount.

### Files

```
src/app/(app)/procedures/
  page.tsx
  ProceduresList.tsx
  actions.ts
src/components/
  ProcedureDialog.tsx
  DeleteProcedureButton.tsx
src/lib/procedures.ts
src/graphql/types/Procedure.ts
```

## Cross-feature components

- **`BookingRow`** (`src/components/BookingRow.tsx`) — shared row used
  by both Dashboard and the Customer detail page. Takes `startsAt`,
  `status`, optional `customerName`, joined `procedureName`, and a `todayStr`
  for "Today / Tomorrow / Date" relative formatting.
- **`DialogClose` pattern** — every dialog uses the
  `<DialogClose render={<Button variant="outline">Cancel</Button>} />`
  shape because Base UI requires the trigger pattern (you can't put an
  `onClick` on the cancel button directly).
- **`AlertDialog`** for destructive confirmations (delete buttons).

## What's not here yet

See [product.md#out-of-scope-for-now](./product.md#out-of-scope-for-now)
and [product.md#roadmap-signals](./product.md#roadmap-signals) for
deferred features and the order they'd land in.
