# Book Commander — Documentation

Topic-organized deep dives. The three short root-level documents
([AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](../ARCHITECTURE.md),
[WORKFLOW.md](../WORKFLOW.md)) are the entry-point. This folder is what
you reach for when you need detail.

## Product

- [product.md](./product.md) — Vision, target user, scope, glossary,
  roadmap.

## Architecture

- [data-model.md](./data-model.md) — Prisma schema walk-through,
  relationships, indexes, soft-delete rationale.
- [graphql.md](./graphql.md) — Schema layout, Pothos conventions, the
  single read path, the `DateTime` scalar.
- [auth.md](./auth.md) — Auth.js v5 setup, sign-in flow, workspace
  provisioning, session strategy.
- [server-actions.md](./server-actions.md) — The single write path,
  validation conventions, error mapping.
- [timezones.md](./timezones.md) — How the calendar picks "today",
  cookie-based TZ resolution, UTC storage.

## Features

- [features.md](./features.md) — Calendar / Bookings, Customers (list +
  detail), Procedures, Dashboard.

## Operations

- [testing.md](./testing.md) — Vitest setup, Playwright session
  bootstrap, what's tested where.
- [operations.md](./operations.md) — Deploy pipeline, env vars, Neon,
  Vercel, CI.

## Specs and plans

The four sub-projects that built the app live under
[`superpowers/`](./superpowers/):

- `specs/2026-04-24-foundation-auth-design.md` — Foundation + Auth
- `specs/2026-04-26-calendar-bookings-design.md` — Calendar + Bookings
- `specs/2026-04-27-customer-detail-page-design.md` — Customer detail
- `plans/*.md` — implementation task lists matching each spec

Treat these as historical context for design decisions. The current code
is the source of truth; specs are not kept in lockstep with later
refactors.
