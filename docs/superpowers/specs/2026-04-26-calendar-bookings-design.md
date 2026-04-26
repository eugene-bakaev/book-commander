# Calendar + Bookings — Design

**Sub-project:** #4 of 4 (Foundation + Auth → Procedures → Customers → **Calendar+Bookings**)
**Date:** 2026-04-26
**Status:** Approved

## Context

Sub-projects #1–#3 are complete and deployed. The app has working auth, workspace isolation, a mobile + desktop shell with three tabs, full Procedures CRUD, and full Customers CRUD. The `/calendar` route is still a stub.

This sub-project replaces that stub with a working day-timeline calendar and a CRUD `Booking` entity that links a customer + procedure to a date/time.

## Goals

1. `Booking` entity scoped to a workspace, linking `Customer` + `Procedure` with `startsAt`, `durationMinutes`, `notes`, and a `status` enum.
2. `/calendar` shows a vertical day timeline (08:00–22:00) with bookings rendered as colored blocks positioned by start time and duration.
3. Master can create bookings via a top-right "Add booking" button **or** by tapping an empty slot.
4. Master can edit any booking (including past ones), change its status (`SCHEDULED` / `COMPLETED` / `CANCELLED` / `NO_SHOW`), or hard-delete it.
5. Booking dialog supports inline "+ New customer" and "+ New procedure" (name-only minimal create) so the master never has to leave the booking flow.
6. Overlapping bookings produce a non-blocking conflict warning the master can override.
7. Day navigation via `Prev / Today / Next` buttons + a clickable date label that opens a native date picker.
8. Calendar works equally on mobile and desktop, inheriting the existing `AppShell` responsive layout.
9. Test scaffolding extended: Vitest lib + GraphQL tests, a single Playwright E2E exercising the full create / edit / status-change / delete / conflict flow.

## Non-Goals

- Week-view, month-view, or agenda-view (day timeline is the only view in MVP).
- Configurable working hours (08:00–22:00 hardcoded).
- Recurring bookings / templates.
- Resource (multi-master) views — schema already supports it but no UI for it.
- Notifications / reminders / SMS.
- Booking history audit log.
- Currency / pricing on a booking (procedure price is informational; not copied to the booking).
- Quick-action status buttons on the timeline (status changes via the booking dialog only).
- Swipe-to-change-day gestures.

## Architecture

Same conventions established in sub-projects #2 and #3:

- **Single write path: server actions.** Create / update / delete go through Next.js server actions in `src/app/(app)/calendar/actions.ts`. They return the same `ActionResult` shape (`{ ok: true, ... } | { ok: false, error }`).
- **Single read path: GraphQL.** A new `bookings(from: DateTime!, to: DateTime!)` query is the only read interface from server components or any future external API consumer.
- **Business logic in `src/lib/bookings.ts`.** Pure `(ctx, args)` functions — `listBookings`, `createBooking`, `updateBooking`, `deleteBooking`, `detectConflicts`. Reuses `ValidationError` and `NotFoundError` from `src/lib/errors.ts`.
- **Server-component page + client islands.** `page.tsx` is a server component that fetches the day's data once via `serverGraphQLClient()` and passes it into a client wrapper that owns dialog state and the timeline.
- **Day navigation by URL param.** `?date=YYYY-MM-DD` drives the page; navigation buttons call `router.push("?date=...")`. No client routing state. Browser TZ resolution explained in §UI.

## Data Model

### Prisma changes

```prisma
enum BookingStatus {
  SCHEDULED
  COMPLETED
  CANCELLED
  NO_SHOW
}

model Booking {
  id              String        @id @default(cuid())
  workspaceId     String
  customerId      String
  procedureId     String
  startsAt        DateTime      // timestamptz, stored UTC
  durationMinutes Int
  status          BookingStatus @default(SCHEDULED)
  notes           String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  customer  Customer  @relation(fields: [customerId],  references: [id], onDelete: Restrict)
  procedure Procedure @relation(fields: [procedureId], references: [id], onDelete: Restrict)

  @@index([workspaceId, startsAt])
  @@index([customerId])
  @@index([procedureId])
}
```

Plus reverse relations on existing models:

```prisma
model Workspace { /* ... */ bookings Booking[] }
model Customer  { /* ... */ bookings Booking[] }
model Procedure { /* ... */ bookings Booking[] }
```

### Decisions baked in

- **`onDelete: Restrict` on `customer` and `procedure`** — prevents removing a customer or procedure that still has bookings. The lib for those entities catches Prisma's `P2003` error and rethrows as `ValidationError("Customer has bookings; cancel or delete them first")` (analogous message for procedures). Forces the master to consciously deal with linked bookings instead of silently orphaning them.
- **No `endsAt` column** — derived from `startsAt + durationMinutes`.
- **`@@index([workspaceId, startsAt])`** — supports the day-window query.
- **Cascade from workspace** — same pattern as procedures and customers.
- **No soft-delete column** — `status = CANCELLED` is the soft-delete equivalent. Hard-delete is a real `DELETE`.
- **`tests/setup.ts`** — `prisma.booking.deleteMany()` is added as the **first** entry in the truncation `$transaction`, so it runs before customer/procedure cleanup and satisfies the `Restrict` FK.

## Lib API & Validation

`src/lib/bookings.ts` exports:

```typescript
export async function listBookings(
  ctx: GraphQLContext,
  args: { from: Date; to: Date },
): Promise<BookingWithRelations[]>;

export async function createBooking(
  ctx: GraphQLContext,
  args: {
    customerId: string;
    procedureId: string;
    startsAt: Date;
    durationMinutes: number;
    notes?: string | null;
    status?: BookingStatus;
  },
): Promise<{ booking: Booking; conflicts: Booking[] }>;

export async function updateBooking(
  ctx: GraphQLContext,
  id: string,
  args: Partial<CreateArgs> & { status?: BookingStatus },
): Promise<{ booking: Booking; conflicts: Booking[] }>;

export async function deleteBooking(
  ctx: GraphQLContext,
  id: string,
): Promise<true>;

export async function detectConflicts(
  ctx: GraphQLContext,
  args: { startsAt: Date; durationMinutes: number; ignoreId?: string },
): Promise<Booking[]>;
```

### Validation rules (throw `ValidationError`)

- `customerId` and `procedureId`: required; verified to belong to `ctx.workspaceId` via `findFirst`. Cross-workspace IDs throw `NotFoundError`.
- `startsAt`: required, must be a valid `Date`. No upper/lower bound (master can backfill).
- `durationMinutes`: required, integer, `1 ≤ x ≤ 1440`.
- `notes`: optional, trimmed, max length 1000, empty string normalized to `null`.
- `status`: defaults to `SCHEDULED` on create; on update must be a valid enum value.

### Conflict detection (warning, not error)

`detectConflicts` returns the list of overlapping bookings where:
- `workspaceId = ctx.workspaceId`
- `status NOT IN (CANCELLED, NO_SHOW)`
- Time-window overlap: `existing.startsAt < new.endsAt` AND `existing.endsAt > new.startsAt`
- `id !== ignoreId` (so a booking is not flagged as conflicting with itself when being edited).

`createBooking` and `updateBooking` always succeed (assuming validation passes) and return the conflicts in the result. The dialog decides whether to close immediately or show a "Save anyway / Cancel" banner.

### Touch-ups to existing libs

- `src/lib/customers.ts#deleteCustomer`: wrap the `deleteMany` in try/catch; on Prisma `P2003`, throw `ValidationError("Customer has bookings; cancel or delete them first")`.
- `src/lib/procedures.ts#deleteProcedure`: same pattern, with the procedure-flavored message.
- New unit tests cover both paths (existing tests still pass — the `P2003` only fires when bookings exist, which prior tests didn't create).

## GraphQL

Add `src/graphql/types/Booking.ts`:

```graphql
type Booking {
  id: ID!
  startsAt: DateTime!
  durationMinutes: Int!
  status: BookingStatus!
  notes: String
  customer: BookingCustomerSummary!
  procedure: BookingProcedureSummary!
}

type BookingCustomerSummary { id: ID! name: String! }
type BookingProcedureSummary { id: ID! name: String! }

enum BookingStatus { SCHEDULED COMPLETED CANCELLED NO_SHOW }

extend type Query {
  bookings(from: DateTime!, to: DateTime!): [Booking!]!
}
```

`DateTime` is registered as a Pothos scalar in `src/graphql/builder.ts`:

```typescript
builder.scalarType("DateTime", {
  serialize: (v) => (v as Date).toISOString(),
  parseValue: (v) => new Date(v as string),
});
```

No new dependency needed. The summary types embed only the fields the calendar needs; the existing top-level `Customer`/`Procedure` types remain untouched.

The schema file (`src/graphql/schema.ts`) gets one new line: `import "./types/Booking";`.

## Server Actions

`src/app/(app)/calendar/actions.ts`:

```typescript
"use server";

export type ActionResult =
  | { ok: true; conflicts: BookingConflictSummary[] }
  | { ok: false; error: string };

export async function createBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult>;

export async function updateBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult>;

export async function deleteBookingAction(formData: FormData): Promise<void>;
```

Each action calls `revalidatePath("/calendar")` on success. Conflicts are returned as `{ id, customerName, startsAt, durationMinutes }` summaries so the dialog can render them.

## UI

### File layout

```
src/app/(app)/calendar/
  page.tsx              # server: parses ?date=, fetches data, renders shell
  actions.ts            # server actions
  CalendarClient.tsx    # client: dialog/state owner, day-nav buttons
  DayTimeline.tsx       # client: vertical timeline + booking blocks
  BookingDialog.tsx     # client: form + inline "+ New" sub-forms
  DeleteBookingButton.tsx
src/graphql/types/Booking.ts
src/lib/bookings.ts
```

### Page (`page.tsx`, server)

1. Read `searchParams.date` (`YYYY-MM-DD`). If missing, render the client wrapper with `date={null}`; the client effect computes "today" in browser TZ and pushes the URL.
2. If present: parse to `[from, to)` window using a `tz` cookie (set by the same client effect on first load via `document.cookie = "tz=" + Intl.DateTimeFormat().resolvedOptions().timeZone`). Falls back to server-local TZ when cookie absent.
3. Fetch in one round trip: `bookings(from, to) { … }` + `customers { id name }` + `procedures { id name price }`.
4. Render `<CalendarClient date={...} bookings={...} customers={...} procedures={...} />` with the three server actions passed as props.

### `<CalendarClient>`

Holds:
- `dialogOpen: boolean`
- `editing: BookingRow | null`
- `prefillStartsAt: Date | null`

Renders:
- Top bar: `Prev / Today / Next` buttons, clickable date label that opens a hidden `<input type="date">` and `router.push("?date=…")` on change, top-right "Add booking" button (`data-testid="booking-add"`).
- `<DayTimeline>` with all today's bookings + a callback for empty-slot taps.
- `<BookingDialog>` with `key={editing?.id ?? "new"}` (proven pattern from Procedures/Customers to fully reset the form).

### `<DayTimeline>` (client, presentational)

- Vertical timeline 08:00–22:00. Hour rows are 60 px on `< md`, 72 px on `≥ md` (≈1 px per minute → 1.2 px per minute). The whole timeline is `position: relative`.
- For each booking with `status NOT IN (CANCELLED, NO_SHOW)`: rendered as an absolutely-positioned block at `top = (minutesSince0800) * pxPerMin`, `height = durationMinutes * pxPerMin`. Status colors:
  - `SCHEDULED` — `bg-blue-50 border-l-4 border-blue-500`
  - `COMPLETED` — `bg-emerald-50 border-l-4 border-emerald-500`
- For each booking with `status IN (CANCELLED, NO_SHOW)`: rendered as a thin (16 px) full-width strip at the same vertical position, line-through, opacity 0.5, color red (`NO_SHOW`) or gray (`CANCELLED`). Tap still opens the edit dialog.
- Bookings outside the window: clipped to the visible range with a small `↑` or `↓` indicator at the clipped edge.
- Overlapping bookings split horizontal space evenly within their overlapping group.
- Empty regions are tappable (`role="button"`, `data-testid="timeline-empty"`); tap opens the dialog with `prefillStartsAt = roundedToNearest15Min(tappedTime)`.
- Each block: `data-testid="booking-block"`, with `data-booking-id` attribute for E2E selection.

### `<BookingDialog>` (client)

Same shape as `ProcedureDialog` / `CustomerDialog`:

- `useActionState(createBookingAction | updateBookingAction, null)` for form state.
- `useCallback` on `handleOpenChange`, `noValidate` on the form, `<DialogClose render={<Button variant="outline">Cancel</Button>} />`.

Fields (top to bottom):

- **Customer** — searchable native `<select>` listing all workspace customers, with `+ New customer` as the last option. Selecting `+ New customer` toggles an inline mini-form (name input + Save button) that calls `createCustomerAction`; on success the dropdown re-fetches via `router.refresh()` and the new customer is auto-selected.
- **Procedure** — same pattern.
- **Date/Time** — `<input type="datetime-local">`, prefilled from `prefillStartsAt` or `editing.startsAt`.
- **Duration (minutes)** — `<input type="number" min=5 max=1440 step=5 defaultValue=60>`.
- **Status** (edit mode only) — `<select>` of the four enum values.
- **Notes** — `<Textarea>` (already added in sub-project #3).

Inline error rendering: `state.error` shown above the form when not `ok`.

Inline conflict banner: when the action returns `{ ok: true, conflicts: [...] }` with non-empty conflicts and the user hasn't already confirmed, show a yellow banner ("Overlaps with: Anna K. 09:00 — 60 min") with `Save anyway` (re-submits with hidden `force=1`) and `Cancel` (closes dialog without saving). Implementation note: the action *always* writes; the "force" flag just tells the dialog to close on the next response instead of showing the banner again.

### Status changes

A booking's status is changed by editing it (open dialog → change Status select → Save). No quick-action buttons on the timeline in MVP. Adding inline `Mark complete` buttons is straightforward later.

### Mobile vs desktop

- `< md`: timeline full-width, hour gutter `w-12`, blocks fill remaining width. `BottomTabBar` highlights `/calendar`.
- `≥ md`: shell wraps at `max-w-3xl`; timeline constrained to that width. Same component, same logic, responsive Tailwind classes only.

### Data-testids for E2E

`booking-add`, `booking-block`, `timeline-empty`, `booking-customer-select`, `booking-procedure-select`, `booking-startsat`, `booking-duration`, `booking-status`, `booking-notes`, `booking-save`, `booking-cancel`, `booking-delete`, `booking-new-customer-toggle`, `booking-new-procedure-toggle`, `calendar-prev`, `calendar-today`, `calendar-next`, `calendar-date-label`.

## Testing

### Vitest — `tests/lib/bookings.test.ts`

- `listBookings` — empty, window filtering, workspace isolation, ordering, includes relations.
- `createBooking` — happy path; default status; cross-workspace customer/procedure → `NotFoundError`; invalid duration / notes-too-long → `ValidationError`; returns `{ booking, conflicts }` with conflicts respecting the CANCELLED/NO_SHOW exclusion.
- `updateBooking` — partial updates; cross-workspace id → `NotFoundError`; conflict re-check uses post-update window; `ignoreId` excludes the booking from its own conflict list.
- `deleteBooking` — workspace-scoped; cross-workspace id → `NotFoundError`.

### Vitest — touch-up tests

- `tests/lib/customers.test.ts`: deleting a customer that has a booking throws `ValidationError("Customer has bookings; cancel or delete them first")`.
- `tests/lib/procedures.test.ts`: deleting a procedure that has a booking throws the analogous `ValidationError`.

### Vitest — `tests/graphql/bookings.test.ts`

- `bookings(from, to)` returns `[]` for a fresh user.
- After seeding rows in user's workspace + 1 in another workspace within the window, query returns only the user's rows, ordered by `startsAt`, with `customer.name` and `procedure.name` resolved.

### Playwright E2E — `e2e/calendar.spec.ts`

Single comprehensive test (matches the procedures/customers shape). Uses the existing `signInAs` fixture. Pre-seeds one customer + one procedure via direct DB writes (lighter than driving through the UI).

1. Sign in as a fresh master.
2. Navigate to `/calendar` — heading visible, today's date label visible, empty timeline.
3. Click `Add booking` → dialog opens.
4. Pick the seeded customer + procedure, set datetime to today 10:00, duration 60, default status → Save. Booking block appears with the customer's name.
5. Tap empty slot at 12:00 → dialog opens with prefilled `startsAt`.
6. Toggle inline `+ New customer`, enter "Walk-in", save the inner mini-form → outer form continues with "Walk-in" selected → Save the booking. New block appears.
7. Tap the first booking → change status to `CANCELLED` → Save → block becomes the thin grayed-out strip.
8. Tap the cancelled booking → click `Delete` → confirm in alert dialog → strip disappears.
9. Click `Prev` day → URL updates to `?date=...`; timeline shows yesterday's bookings (empty).
10. Click `Today` → returns to today; bookings still there.
11. Conflict path: open `Add booking`, set datetime to today 12:30 (overlaps the 12:00 from step 6) → conflict banner appears with the overlap summary → click `Save anyway` → both blocks visible, splitting the horizontal width.

### CI

No new infrastructure. Existing GitHub Actions workflow runs Vitest + Playwright, picks up the new specs automatically.

## Definition of Done

1. `prisma/schema.prisma` has the `Booking` model + `BookingStatus` enum + reverse relations on `Workspace`/`Customer`/`Procedure`. Migration applied locally and on Vercel/Neon.
2. `src/lib/bookings.ts` exports `listBookings`, `createBooking`, `updateBooking`, `deleteBooking`, `detectConflicts`. All Vitest tests pass.
3. `src/lib/customers.ts` and `src/lib/procedures.ts` surface `ValidationError` when deleting an entity that still has bookings. Tests cover both.
4. GraphQL `bookings(from, to)` query returns workspace-scoped rows with relations resolved. Tests pass.
5. `/calendar` renders the day timeline, supports day navigation by URL param, and supports both creation entry points (top-right button + tap empty slot).
6. Booking dialog supports: create, edit, status change, inline "+ New customer" / "+ New procedure", inline conflict banner with `Save anyway`.
7. Hard-delete supported via a confirm alert dialog.
8. CANCELLED / NO_SHOW bookings render as thin grayed-out strips and are excluded from conflict detection.
9. Page works on mobile (≤ 390 px wide) and desktop (≥ 1024 px) with the same component, only CSS differences.
10. Playwright E2E `e2e/calendar.spec.ts` passes locally and in CI.
11. `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`, `pnpm build` all exit 0.
12. PR merged to `main` → CI green → Vercel deploys → calendar works in production.

## Open Questions / Future Work

- Configurable working hours per workspace (timeline range) — workspace-settings sub-project.
- Week-view and month-view alternates.
- Recurring bookings, templates, reminders.
- Quick-action buttons on the timeline (`Mark complete`, `Mark no-show`).
- Booking history / audit log.
- Resource (multi-master) views — schema already supports it; UI is the gap.
- Currency on procedure price (workspace-level setting).
- Apollo Client / TanStack Query for client-side caching once optimistic updates start mattering.
