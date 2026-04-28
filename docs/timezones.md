# Time zones

Bookings are stored as UTC `timestamptz`. The challenge is rendering
"today" correctly for a user in any IANA zone, without coupling the
server to a single zone.

## Storage

`Booking.startsAt` is a Postgres `timestamptz`. Prisma serializes it as
a JS `Date`, GraphQL serializes it as ISO-8601 (via the `DateTime`
scalar). All stored values are UTC; **no row carries a TZ name**.

Client-side, we never round-trip a timestamp through a "naive" string —
either it's a `Date` or an ISO string with a `Z` / offset.

## Resolving the user's "today"

The first time a signed-in user opens the calendar, a small client effect
sets a cookie:

```ts
document.cookie = "tz=" + Intl.DateTimeFormat().resolvedOptions().timeZone +
  "; path=/; max-age=" + (60 * 60 * 24 * 365);
```

Subsequent server requests read that cookie:

```ts
const cookieStore = await cookies();
const tz = cookieStore.get("tz")?.value ?? fallbackTz();
```

`fallbackTz()` returns the server-local zone via `Intl.DateTimeFormat()`,
so even a brand-new visit (cookie not yet set) doesn't render
midnight-in-UTC by mistake.

## Day window math

`src/lib/calendar-tz.ts#dayWindowInTz(dateStr, tz)` is the only place
this math happens:

```ts
export function dayWindowInTz(dateStr: string, tz: string): { from: Date; to: Date } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) throw new Error(`Invalid date string: ${dateStr}`);
  const [, y, m, d] = match;
  const next = new Date(Number(y), Number(m) - 1, Number(d) + 1);
  const nextStr = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
  return {
    from: fromZonedTime(`${dateStr}T00:00:00`, tz),
    to:   fromZonedTime(`${nextStr}T00:00:00`, tz),
  };
}
```

`fromZonedTime` (date-fns-tz) takes a wall-clock string + IANA zone and
returns the UTC `Date` corresponding to that local moment. So
`dayWindowInTz("2026-04-27", "America/New_York")` returns the UTC `Date`
range `[2026-04-27T04:00:00Z, 2026-04-28T04:00:00Z)`.

The Prisma query then filters with `startsAt: { gte: from, lt: to }`.

## Day navigation

The calendar page uses `?date=YYYY-MM-DD` as the navigation primitive.
`Prev / Today / Next` push a new URL; the server component re-fetches
the day window for the new date. The clickable date label opens a native
`<input type="date">` that pushes the chosen date.

The string is **always interpreted in the user's TZ**, never in UTC.
That means a `?date=2026-04-27` URL means "April 27 in your zone" —
sharing a link across zones gives different windows, which is the
correct behavior for "show me my day".

## Why a cookie, not a query param

We considered putting `tz` in the URL alongside `date`, and rejected it:

- Cookies persist across pages without polluting URLs.
- Server-rendered pages get the TZ on the *first* request after the
  cookie is set, no client roundtrip needed.
- The TZ rarely changes; a per-request param would be noise.

Trade-off: the very first visit (before the cookie is set) renders in
the server's zone. The client effect immediately sets the cookie and
pushes `?date=...`, which causes a re-render in the correct zone, so
this only affects the initial paint.

## Future work

The 08:00–22:00 timeline range is hardcoded in `DayTimeline.tsx`. When
configurable working hours land, they'll be a per-Workspace setting and
the timeline will read them from the workspace context. The
`dayWindowInTz` helper won't change.

## Cross-references

- [features.md](./features.md#calendar) — calendar UX detail.
- `docs/superpowers/specs/2026-04-26-calendar-bookings-design.md` —
  original design, including the alternative TZ-handling strategies that
  were considered.
