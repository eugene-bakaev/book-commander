import { fromZonedTime } from "date-fns-tz";

/**
 * Compute the UTC `[from, to)` window for a local-date string in a given IANA
 * time zone. Example: ("2026-04-27", "America/New_York") returns the UTC
 * Dates corresponding to 2026-04-27T00:00 and 2026-04-28T00:00 in NY local time.
 */
export function dayWindowInTz(dateStr: string, tz: string): { from: Date; to: Date } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  const [, y, m, d] = match;
  const next = new Date(Number(y), Number(m) - 1, Number(d) + 1);
  const nextStr = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(
    next.getDate(),
  ).padStart(2, "0")}`;

  return {
    from: fromZonedTime(`${dateStr}T00:00:00`, tz),
    to: fromZonedTime(`${nextStr}T00:00:00`, tz),
  };
}

/** Default IANA zone if no `tz` cookie is set (server-local). */
export function fallbackTz(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
