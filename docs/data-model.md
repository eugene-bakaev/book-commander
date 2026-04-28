# Data model

The Prisma schema in `prisma/schema.prisma` is the source of truth.
This page walks through what's there and why each decision was made.

## Diagram

```
              ┌──────────────────────┐
              │       User           │
              │  id, email, name,    │
              │  image, defaultWS?   │
              └──────────┬───────────┘
                          │ 1
                          │
            (defaultWorkspace) │ memberships
                          │
                          │ ★
              ┌──────────────────────┐
              │     Workspace        │
              │  id, name            │
              └──────────┬───────────┘
                          │ 1
            ┌────────────┼────────────┐
            │            │            │
            ▼            ▼            ▼
        Procedure    Customer      Booking
            ▲        (1..*)        (1..*)
            │                       │
            └──── BookingProcedure ◄┘
                  ordered rows

  Auth.js adapter tables: Account, Session, VerificationToken
```

## Models

### `User`

Owned by Auth.js's Prisma adapter. We add two app-specific fields.

```prisma
model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  name               String?
  image              String?
  emailVerified      DateTime?
  createdAt          DateTime @default(now())
  defaultWorkspaceId String?
  defaultWorkspace   Workspace? @relation("DefaultWorkspace", ...)

  accounts    Account[]
  sessions    Session[]
  memberships WorkspaceMembership[]
}
```

- `defaultWorkspaceId` is **nullable** to tolerate the brief window
  between user-creation and workspace-provisioning. `buildContext`
  defensively re-runs `provisionDefaultWorkspace` if it ever finds a
  user without one.
- `name` and `image` come from the Google profile; we don't curate them.

### `Workspace`

```prisma
model Workspace {
  id        String   @id @default(cuid())
  name      String
  createdAt DateTime @default(now())

  memberships WorkspaceMembership[]
  defaultFor  User[]    @relation("DefaultWorkspace")
  procedures  Procedure[]
  customers   Customer[]
  bookings    Booking[]
}
```

- One signed-in user = one workspace today. The reverse relations on
  `Procedure | Customer | Booking` mean cascading workspace deletion
  drops everything (which we never do in app code, but is the right
  default).

### `WorkspaceMembership`

```prisma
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
```

Why introduce a join table when each user has exactly one workspace
today? Because the *next* product shape — "a salon with several
masters" — is many-to-many, and migrating an existing 1:1 model into a
join table later would touch every row. Adding the table now means
"add a second master" becomes an additive change, not a migration.

The single-value `WorkspaceRole` enum sets up the same trick: extending
it later with `STAFF`/`VIEWER`/`ADMIN` is a Prisma enum migration that
doesn't touch existing rows.

### `Procedure`

```prisma
model Procedure {
  id          String   @id @default(cuid())
  workspaceId String
  name        String
  price       Decimal? @db.Decimal(10, 2)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  bookingProcedures BookingProcedure[]

  @@index([workspaceId])
}
```

- `price` is `Decimal(10,2)` — precise; never expose as a JS number to
  the GraphQL client without `.toNumber()` (the type module does this).
- The reverse relation goes through `BookingProcedure`. Note that
  **deletes are restricted** by the join row FK — see Booking.

### `Customer`

```prisma
model Customer {
  id          String    @id @default(cuid())
  workspaceId String
  name        String
  phone       String?
  notes       String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  bookings    Booking[]

  @@index([workspaceId])
  @@index([workspaceId, name])
}
```

- `(workspaceId, name)` index supports any future name-prefix search
  inside a workspace — currently we sort in JS for case-insensitive
  ordering since Postgres `ORDER BY` would put `Charlie` before `alice`.
  The list is at most a few hundred rows for one master, so JS sort is
  fine.

### `Booking`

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
  startsAt        DateTime
  durationMinutes Int
  status          BookingStatus @default(SCHEDULED)
  notes           String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  customer  Customer  @relation(fields: [customerId],  references: [id], onDelete: Restrict)
  procedures BookingProcedure[]

  @@index([workspaceId, startsAt])
  @@index([customerId])
}

model BookingProcedure {
  id          String @id @default(cuid())
  bookingId   String
  procedureId String
  position    Int

  booking   Booking   @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  procedure Procedure @relation(fields: [procedureId], references: [id], onDelete: Restrict)

  @@unique([bookingId, position])
  @@index([procedureId])
}
```

Decisions baked in here:

- **Multiple procedures per booking.** `BookingProcedure` stores ordered
  procedure entries. `(bookingId, procedureId)` is intentionally *not*
  unique, so the same procedure can appear multiple times in one booking.
  `durationMinutes` remains an appointment-level manual field; procedure
  rows do not carry their own duration or price snapshot.
- **`onDelete: Restrict` on `customer` and procedure join rows.**
  Deleting a customer/procedure that still has bookings is forbidden by
  the DB.
  `src/lib/customers.ts#deleteCustomer` and
  `src/lib/procedures.ts#deleteProcedure` catch the Prisma `P2003` and
  rethrow as `ValidationError("Customer has bookings; cancel or delete
  them first")` — forces the master to consciously deal with linked
  bookings.
- **`startsAt` is `DateTime` (Postgres `timestamptz`)** stored in UTC.
  See [timezones.md](./timezones.md).
- **No `endsAt` column.** Derived from `startsAt + durationMinutes`.
- **`@@index([workspaceId, startsAt])`** powers the day-window query
  used by both the calendar and the dashboard.
- **No soft-delete column.** Status is the soft-delete equivalent —
  `CANCELLED` keeps the row but excludes it from conflict detection and
  from the active timeline view. Hard deletes are real `DELETE`s.

### Auth.js adapter tables

`Account`, `Session`, `VerificationToken` follow the
`@auth/prisma-adapter` shape exactly. We don't extend them. Sessions are
**database-backed** (not JWT) — see [auth.md](./auth.md).

## Migration order matters in tests

`tests/setup.ts` truncates rows in this order in `beforeEach`:

```
Booking
  → Customer
  → Procedure
  → Session
  → Account
  → WorkspaceMembership
  → User
  → Workspace
  → VerificationToken
```

Postgres enforces FKs even within a single transaction's `deleteMany`
calls, so children must go before parents. When you add a model with FKs
into an existing one, **add it to the *front* of this list** so it gets
truncated before its parent.

## Adding a new model

1. Edit `prisma/schema.prisma`.
2. `pnpm prisma:migrate --name <kebab-case-description>`.
3. Add the model to `tests/setup.ts` truncation order if it has FKs from
   other models.
4. If the model is workspace-owned (most are), include
   `workspaceId String` + `workspace Workspace @relation(..., onDelete:
   Cascade)` and `@@index([workspaceId])`.
5. Add a lib file in `src/lib/<feature>.ts` with `(ctx, args)` functions
   that always filter by `ctx.workspaceId`.
6. Add a Pothos type in `src/graphql/types/`.
7. Tests in `tests/lib/<feature>.test.ts` and
   `tests/graphql/<feature>.test.ts`.

See [WORKFLOW.md](../WORKFLOW.md#add-a-new-feature-page) for the full
recipe.
