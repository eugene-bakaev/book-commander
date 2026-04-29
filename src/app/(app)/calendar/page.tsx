import { cookies } from "next/headers";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { dayWindowInTz, fallbackTz } from "@/lib/calendar-tz";
import { CalendarClient } from "./CalendarClient";
import {
  createBookingAction,
  deleteBookingAction,
  updateBookingAction,
} from "./actions";

type BookingItem = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
  notes: string | null;
  customer: { id: string; name: string };
  procedures: { id: string; name: string }[];
};

type CustomerItem = { id: string; name: string };
type ProcedureItem = { id: string; name: string };

type CalendarResult = {
  bookings: BookingItem[];
  customers: CustomerItem[];
  procedures: ProcedureItem[];
};

const CALENDAR_QUERY = /* GraphQL */ `
  query Calendar($from: DateTime!, $to: DateTime!) {
    bookings(from: $from, to: $to) {
      id
      startsAt
      durationMinutes
      status
      notes
      customer {
        id
        name
      }
      procedures {
        id
        name
      }
    }
    customers {
      id
      name
    }
    procedures {
      id
      name
    }
  }
`;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const tz = cookieStore.get("tz")?.value ?? fallbackTz();
  const locale = cookieStore.get("locale")?.value ?? "uk";

  const dateRaw = params.date;
  const date = typeof dateRaw === "string" ? dateRaw : null;

  const customerRaw = params.customer;
  const initialCustomerId = typeof customerRaw === "string" ? customerRaw : null;

  // First visit: no `?date=` param yet. Render the client wrapper with empty
  // data; the client effect picks "today" in browser TZ and pushes the URL.
  if (!date) {
    return (
      <section className="mx-auto max-w-3xl p-4 md:p-6">
        <CalendarClient
          date={null}
          tz={tz}
          locale={locale}
          bookings={[]}
          customers={[]}
          procedures={[]}
          createAction={createBookingAction}
          updateAction={updateBookingAction}
          deleteAction={deleteBookingAction}
          initialCustomerId={initialCustomerId}
        />
      </section>
    );
  }

  const { from, to } = dayWindowInTz(date, tz);
  const client = await serverGraphQLClient();
  const data = await client.request<CalendarResult>(CALENDAR_QUERY, {
    from: from.toISOString(),
    to: to.toISOString(),
  });

  return (
    <section className="mx-auto max-w-3xl p-4 md:p-6">
      <CalendarClient
        date={date}
        tz={tz}
        locale={locale}
        bookings={data.bookings}
        customers={data.customers}
        procedures={data.procedures}
        createAction={createBookingAction}
        updateAction={updateBookingAction}
        deleteAction={deleteBookingAction}
        initialCustomerId={initialCustomerId}
      />
    </section>
  );
}
