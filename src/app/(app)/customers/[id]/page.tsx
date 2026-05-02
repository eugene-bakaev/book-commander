import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { BookingRow, dateStr } from "@/components/BookingRow";
import {
  createCustomerAction,
  deleteCustomerWithResultAction,
  updateCustomerAction,
} from "@/app/(app)/customers/actions";
import { CustomerDetailActions } from "./CustomerDetailActions";

type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type BookingItem = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: BookingStatus;
  customer: { id: string; name: string };
  procedures: { id: string; name: string }[];
};

type CustomerData = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  stats: {
    totalBookings: number;
    completedBookings: number;
    noShowBookings: number;
    cancelledBookings: number;
    pastBookingsCount: number;
    lastVisit: string | null;
    nextVisit: string | null;
    totalSpent: number;
  };
  upcomingBookings: BookingItem[];
  pastBookings: BookingItem[];
};

type Result = { customer: CustomerData | null };

const QUERY = /* GraphQL */ `
  query CustomerDetail($id: ID!, $pastTake: Int!) {
    customer(id: $id) {
      id
      name
      phone
      notes
      stats {
        totalBookings
        completedBookings
        noShowBookings
        cancelledBookings
        pastBookingsCount
        lastVisit
        nextVisit
        totalSpent
      }
      upcomingBookings {
        id
        startsAt
        durationMinutes
        status
        customer { id name }
        procedures { id name }
      }
      pastBookings(skip: 0, take: $pastTake) {
        id
        startsAt
        durationMinutes
        status
        customer { id name }
        procedures { id name }
      }
    }
  }
`;

const PAST_PAGE_SIZE = 20;

const MAX_PAST_TAKE = 200;

function parsePastTake(raw: string | string[] | undefined): number {
  if (typeof raw !== "string") return PAST_PAGE_SIZE;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return PAST_PAGE_SIZE;
  return Math.min(n, MAX_PAST_TAKE);
}


type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type RouteParams = Promise<{ id: string }>;

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const pastTake = parsePastTake(sp.past);

  const client = await serverGraphQLClient();
  const fmt = await getFormatter();
  const t = await getTranslations("customers");
  const data = await client.request<Result>(QUERY, { id, pastTake });

  if (!data.customer) notFound();

  function formatVisitDate(iso: string | null): string {
    if (!iso) return "—";
    return fmt.dateTime(new Date(iso), { month: "short", day: "numeric", year: "numeric" });
  }

  const c = data.customer;
  const today = dateStr(new Date());
  const noShowsAndCancelled = c.stats.noShowBookings + c.stats.cancelledBookings;
  const hasMorePast = c.stats.pastBookingsCount > c.pastBookings.length;
  const nextPastTake = pastTake + PAST_PAGE_SIZE;

  return (
    <section className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <Link
          href="/customers"
          className="text-sm text-muted-foreground hover:underline"
        >
          {t("backLink")}
        </Link>
        <CustomerDetailActions
          customer={{ id: c.id, name: c.name, phone: c.phone, notes: c.notes }}
          createAction={createCustomerAction}
          updateAction={updateCustomerAction}
          deleteAction={deleteCustomerWithResultAction}
        />
      </div>

      <div data-testid="customer-overview" className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold">{c.name}</h1>
            {c.phone && (
              <p className="text-sm text-muted-foreground">{c.phone}</p>
            )}
            {c.notes && (
              <p className="mt-2 whitespace-pre-wrap text-sm">{c.notes}</p>
            )}
          </div>
          <Link
            href={`/calendar?customer=${c.id}`}
            data-testid="customer-add-booking"
            className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {t("addBooking")}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-total">
          <p className="text-xs text-muted-foreground">{t("totalBookings")}</p>
          <p className="mt-1 text-2xl font-bold">{c.stats.totalBookings}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-completed">
          <p className="text-xs text-muted-foreground">{t("completed")}</p>
          <p className="mt-1 text-2xl font-bold">{c.stats.completedBookings}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-noshows">
          <p className="text-xs text-muted-foreground">{t("noShowsCancelled")}</p>
          <p className="mt-1 text-2xl font-bold">{noShowsAndCancelled}</p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-visits">
          <p className="text-xs text-muted-foreground">{t("visits")}</p>
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">{t("last")}</span>{" "}
            <span className="font-medium">{formatVisitDate(c.stats.lastVisit)}</span>
          </p>
          <p className="text-sm">
            <span className="text-muted-foreground">{t("next")}</span>{" "}
            <span className="font-medium">{formatVisitDate(c.stats.nextVisit)}</span>
          </p>
        </div>
        <div className="rounded-lg border bg-card p-3" data-testid="customer-stat-spent">
          <p className="text-xs text-muted-foreground">{t("totalSpent")}</p>
          <p className="mt-1 text-2xl font-bold">
            {fmt.number(c.stats.totalSpent, { style: "currency", currency: "UAH" })}
          </p>
        </div>
      </div>

      <div>
        <h2 className="mb-3 font-medium">{t("upcoming", { count: c.upcomingBookings.length })}</h2>
        {c.upcomingBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("noUpcoming")}
          </p>
        ) : (
          <ul className="space-y-2">
            {c.upcomingBookings.map((b) => (
              <BookingRow
                key={b.id}
                testId="customer-upcoming-row"
                startsAt={b.startsAt}
                status={b.status}
                procedureName={b.procedures.map((p) => p.name).join(" + ")}
                todayStr={today}
              />
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-medium">{t("past", { count: c.stats.pastBookingsCount })}</h2>
        {c.pastBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("noPast")}
          </p>
        ) : (
          <>
            <ul className="space-y-2">
              {c.pastBookings.map((b) => (
                <BookingRow
                  key={b.id}
                  testId="customer-past-row"
                  startsAt={b.startsAt}
                  status={b.status}
                  procedureName={b.procedures.map((p) => p.name).join(" + ")}
                  todayStr={today}
                />
              ))}
            </ul>
            {hasMorePast && (
              <div className="mt-3 text-center">
                <Link
                  href={`/customers/${c.id}?past=${nextPastTake}`}
                  data-testid="customer-show-more"
                  className="text-sm text-muted-foreground hover:underline"
                >
                  {t("showMore", { n: PAST_PAGE_SIZE })}
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
