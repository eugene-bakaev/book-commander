# Product

## What it is

**Book Commander** is a mobile-first booking app for a single beauty
master to manage their own appointments, customers, and procedures. It is
*not* a public-facing booking site for clients — clients never see this
app. It's a private command-center for the master.

## Target user

A solo beauty master (hair, nails, lashes, makeup, …) running their own
practice. They:

- Book appointments by hand from messages, calls, walk-ins.
- Track customers as people, not as accounts (no client login, no email
  invites).
- Want a calendar that fits in their hand and works offline-ish (the app
  is mobile-first; offline is a future concern).
- Care about who their regulars are, who's flaked, and what they've been
  charged.

The data model accommodates a future "salon with multiple masters"
shape (`Workspace` + `WorkspaceMembership`), but the UI is single-master
today.

## Scope (what the app does today)

| Area | What's there |
|---|---|
| Sign-in | Google OAuth, automatic workspace provisioning on first login |
| Dashboard | Today's count, this-week count, total customers, next 5 upcoming bookings |
| Calendar | Day timeline 08:00–22:00, create / edit / delete bookings, status changes, conflict warnings |
| Customers | List with phone + notes, full detail page with stats and booking history |
| Procedures | Name + optional price; full CRUD |
| Auth-aware nav | Bottom tab bar on mobile, side nav on desktop, account dropdown with sign-out |
| i18n | UI strings in English and Ukrainian; locale switcher in the account dropdown; UAH currency formatted via `Intl.NumberFormat` |

## Out of scope (for now)

Captured here so future agents don't accidentally re-litigate decisions:

- **No public client booking page.** Customers never authenticate.
- **No invitations / sharing.** Each user owns exactly one workspace.
- **No SMS / email reminders.** Future work.
- **No payment processing.** Procedure prices are informational; no
  invoicing.
- **No week / month view of the calendar.** Day timeline only in MVP.
- **No recurring bookings, templates.** Each booking is one-off.
- **No audit log / booking history.** Edits overwrite.
- **No PWA install polish, no offline mode**, beyond what Next.js gives
  for free.

These are explicit deferrals, not bugs. Most of them are listed under
"Open Questions / Future Work" in the relevant `docs/superpowers/specs/`
files with the rationale.

## Glossary

Domain words you'll encounter in code, specs, and docs.

| Term | Meaning |
|---|---|
| **Master** | The signed-in user; the person who provides services. |
| **Workspace** | A tenant boundary. One master = one Workspace today; the schema supports multi-master later. Owns Customers, Procedures, Bookings. |
| **Membership** | The join table linking a User to a Workspace, with a `role` (currently always `OWNER`). Future roles like `STAFF` would land here. |
| **Customer** | A person the master serves. No login, no email required (just a name; phone and notes are optional). |
| **Procedure** | A service the master offers (e.g. "Haircut", "Coloring"). Has a name and an optional `price` (a Prisma `Decimal`). |
| **Booking** | A scheduled appointment: customer + one or more ordered procedure entries + start time + duration + status + optional notes. |
| **Status** (booking) | `SCHEDULED` (default), `COMPLETED`, `CANCELLED`, `NO_SHOW`. Status is also our soft-delete: cancelled bookings are still visible in history but excluded from conflict detection. |
| **Conflict** | When a new/edited booking overlaps an existing active (non-cancelled / non-no-show) booking. Surfaced as a non-blocking warning in the booking dialog with a "Save anyway" affordance. |
| **AppShell** | The chrome around every authenticated page: top header (workspace name + avatar), bottom tab bar (mobile), side nav (desktop). |

## Roadmap signals

These aren't promises, but they're the natural next steps the codebase
is shaped to absorb. Each maps to an "Open Questions / Future Work"
note in one of the specs.

### Near-term, low risk
- Quick-action buttons on the timeline (`Mark complete`, `Mark no-show`)
- Configurable working hours per workspace (replace hardcoded 08:00–22:00)
- Customer search/filter on the list page
- Currency setting per workspace

### Medium-term
- Capacitor wrapper → Android build (the architectural rules in
  [AGENTS.md](../AGENTS.md) and `docs/superpowers/specs/2026-04-24-foundation-auth-design.md`
  exist precisely to keep this cheap)
- PWA manifest + offline shell
- Apollo Client / TanStack Query for client-side caching once optimistic
  updates start mattering
- Sentry / observability when first real users hit the deployed app

### Larger, schema-touching
- Multi-master workspaces (UI work; schema is ready)
- Resource (multi-master) calendar views
- Recurring bookings, templates
- Booking history / audit log
- Postgres RLS if the DB is ever shared across untrusted tenants
- Notifications / SMS / email reminders

## Cross-references

- [features.md](./features.md) — feature-by-feature behavior detail.
- [data-model.md](./data-model.md) — what each domain term looks like in
  Postgres.
- `requirements.md` — the original sketchy product brief from before the
  specs were written. Kept for historical context; specs supersede it.
