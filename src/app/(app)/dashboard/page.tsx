import { cookies } from "next/headers";
import Link from "next/link";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { dayWindowInTz, fallbackTz } from "@/lib/calendar-tz";

type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type BookingItem = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: BookingStatus;
  customer: { name: string };
  procedure: { name: string };
};

const UPCOMING_QUERY = /* GraphQL */ `
  query UpcomingBookings($from: DateTime!, $to: DateTime!) {
    bookings(from: $from, to: $to) {
      id
      startsAt
      durationMinutes
      status
      customer { name }
      procedure { name }
    }
  }
`;

const WEEK_QUERY = /* GraphQL */ `
  query WeekBookings($from: DateTime!, $to: DateTime!) {
    bookings(from: $from, to: $to) {
      id
      status
    }
  }
`;

const CUSTOMERS_QUERY = /* GraphQL */ `
  query DashboardCustomers {
    customers { id }
  }
`;

function dateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatBookingTime(startsAt: string, todayStr: string): string {
  const d = new Date(startsAt);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (dateStr(d) === todayStr) return time;
  const datePart = d.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${datePart} · ${time}`;
}

function statusBadgeClass(status: BookingStatus): string {
  switch (status) {
    case "SCHEDULED":  return "bg-blue-100 text-blue-800";
    case "COMPLETED":  return "bg-emerald-100 text-emerald-800";
    case "CANCELLED":  return "bg-gray-100 text-gray-500";
    case "NO_SHOW":    return "bg-red-100 text-red-700";
  }
}

function statusLabel(status: BookingStatus): string {
  switch (status) {
    case "SCHEDULED": return "Scheduled";
    case "COMPLETED": return "Completed";
    case "CANCELLED": return "Cancelled";
    case "NO_SHOW":   return "No-show";
  }
}

export default async function DashboardPage() {
  const jar = await cookies();
  const tz = jar.get("tz")?.value ?? fallbackTz();
  const now = new Date();
  const today = dateStr(now);

  const weekEnd = dateStr(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));
  const { from: todayFrom, to: todayTo } = dayWindowInTz(today, tz);
  const { from: weekFrom } = dayWindowInTz(today, tz);
  const weekToDate = dayWindowInTz(weekEnd, tz).to;
  const upcomingFrom = now.toISOString();
  const upcomingTo = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

  const client = await serverGraphQLClient();

  const [todayData, weekData, customersData, upcomingData] = await Promise.all([
    client.request<{ bookings: { id: string; status: BookingStatus }[] }>(
      `query TodayCount($from: DateTime!, $to: DateTime!) { bookings(from: $from, to: $to) { id status } }`,
      { from: todayFrom, to: todayTo },
    ),
    client.request<{ bookings: { id: string; status: BookingStatus }[] }>(WEEK_QUERY, {
      from: weekFrom,
      to: weekToDate,
    }),
    client.request<{ customers: { id: string }[] }>(CUSTOMERS_QUERY),
    client.request<{ bookings: BookingItem[] }>(UPCOMING_QUERY, {
      from: upcomingFrom,
      to: upcomingTo,
    }),
  ]);

  const todayActive = todayData.bookings.filter(
    (b) => b.status === "SCHEDULED" || b.status === "COMPLETED",
  ).length;
  const weekActive = weekData.bookings.filter(
    (b) => b.status !== "CANCELLED" && b.status !== "NO_SHOW",
  ).length;
  const customerCount = customersData.customers.length;
  const upcomingBookings = upcomingData.bookings.slice(0, 5);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <Link
          href="/calendar"
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          + Add booking
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-today"
        >
          <p className="text-sm text-muted-foreground">Today&apos;s bookings</p>
          <p className="mt-1 text-3xl font-bold">{todayActive}</p>
        </div>
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-week"
        >
          <p className="text-sm text-muted-foreground">This week</p>
          <p className="mt-1 text-3xl font-bold">{weekActive}</p>
        </div>
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-customers"
        >
          <p className="text-sm text-muted-foreground">Total customers</p>
          <p className="mt-1 text-3xl font-bold">{customerCount}</p>
        </div>
      </div>

      {/* Upcoming bookings */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">Upcoming bookings</h2>
          <Link href="/calendar" className="text-sm text-muted-foreground hover:underline">
            View calendar →
          </Link>
        </div>

        {upcomingBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No upcoming bookings.{" "}
            <Link href="/calendar" className="underline">
              Add one
            </Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {upcomingBookings.map((b) => (
              <li
                key={b.id}
                data-testid="dashboard-schedule-row"
                className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-4">
                  <span className="w-28 font-mono text-xs tabular-nums text-muted-foreground">
                    {formatBookingTime(b.startsAt, today)}
                  </span>
                  <div>
                    <span className="font-medium">{b.customer.name}</span>
                    <span className="text-muted-foreground"> · {b.procedure.name}</span>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(b.status)}`}
                >
                  {statusLabel(b.status)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
