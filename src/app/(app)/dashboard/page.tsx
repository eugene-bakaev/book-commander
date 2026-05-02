import { cookies } from "next/headers";
import Link from "next/link";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { dayWindowInTz, fallbackTz } from "@/lib/calendar-tz";
import { BookingRow, dateStr } from "@/components/BookingRow";
import { getTranslations } from "next-intl/server";

type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type BookingItem = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: BookingStatus;
  customer: { name: string };
  procedures: { name: string }[];
};

const UPCOMING_QUERY = /* GraphQL */ `
  query UpcomingBookings($from: DateTime!, $to: DateTime!, $take: Int) {
    bookings(from: $from, to: $to, take: $take) {
      id
      startsAt
      durationMinutes
      status
      customer { name }
      procedures { name }
    }
  }
`;

const PAST_QUERY = /* GraphQL */ `
  query PastBookings($from: DateTime!, $to: DateTime!, $take: Int, $orderBy: String) {
    bookings(from: $from, to: $to, take: $take, orderBy: $orderBy) {
      id
      startsAt
      durationMinutes
      status
      customer { name }
      procedures { name }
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

export default async function DashboardPage() {
  const t = await getTranslations("dashboard");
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
  const pastFrom = new Date(now);
  pastFrom.setFullYear(pastFrom.getFullYear() - 1);

  const client = await serverGraphQLClient();

  const [todayData, weekData, customersData, upcomingData, pastData] = await Promise.all([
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
      take: 5,
    }),
    client.request<{ bookings: BookingItem[] }>(PAST_QUERY, {
      from: pastFrom.toISOString(),
      to: now.toISOString(),
      take: 10,
      orderBy: "desc",
    }),
  ]);

  const todayActive = todayData.bookings.filter(
    (b) => b.status === "SCHEDULED" || b.status === "COMPLETED",
  ).length;
  const weekActive = weekData.bookings.filter(
    (b) => b.status !== "CANCELLED" && b.status !== "NO_SHOW",
  ).length;
  const customerCount = customersData.customers.length;
  const upcomingBookings = upcomingData.bookings;
  const pastBookings = pastData.bookings;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <Link
          href="/calendar"
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          {t("addBooking")}
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-today"
        >
          <p className="text-sm text-muted-foreground">{t("todaysBookings")}</p>
          <p className="mt-1 text-3xl font-bold">{todayActive}</p>
        </div>
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-week"
        >
          <p className="text-sm text-muted-foreground">{t("thisWeek")}</p>
          <p className="mt-1 text-3xl font-bold">{weekActive}</p>
        </div>
        <div
          className="rounded-lg border bg-card p-4"
          data-testid="dashboard-stat-customers"
        >
          <p className="text-sm text-muted-foreground">{t("totalCustomers")}</p>
          <p className="mt-1 text-3xl font-bold">{customerCount}</p>
        </div>
      </div>

      {/* Upcoming bookings */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">{t("upcomingBookings")}</h2>
          <Link href="/calendar" className="text-sm text-muted-foreground hover:underline">
            {t("viewCalendar")}
          </Link>
        </div>

        {upcomingBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("noUpcoming")}{" "}
            <Link href="/calendar" className="underline">
              {t("addOne")}
            </Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {upcomingBookings.map((b) => (
              <BookingRow
                key={b.id}
                testId="dashboard-schedule-row"
                startsAt={b.startsAt}
                status={b.status}
                customerName={b.customer.name}
                procedureName={b.procedures.map((p) => p.name).join(" + ")}
                todayStr={today}
              />
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-3">
          <h2 className="font-medium">{t("pastBookings")}</h2>
        </div>

        {pastBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("noPast")}
          </p>
        ) : (
          <ul className="space-y-2">
            {pastBookings.map((b) => (
              <BookingRow
                key={b.id}
                testId="dashboard-past-row"
                startsAt={b.startsAt}
                status={b.status}
                customerName={b.customer.name}
                procedureName={b.procedures.map((p) => p.name).join(" + ")}
                todayStr={today}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
