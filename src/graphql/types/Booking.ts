import type { Decimal } from "@prisma/client/runtime/library";
import { builder } from "../builder";
import { listBookings, type BookingWithRelations } from "@/lib/bookings";

const BookingStatusEnum = builder.enumType("BookingStatus", {
  values: ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const,
});

const BookingCustomerSummaryRef = builder.objectRef<{ id: string; name: string }>(
  "BookingCustomerSummary",
);
BookingCustomerSummaryRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
  }),
});

type ProcedureSummary = {
  id: string;
  name: string;
  price: Decimal | null;
};

const BookingProcedureSummaryRef =
  builder.objectRef<ProcedureSummary>("BookingProcedureSummary");
BookingProcedureSummaryRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    price: t.float({
      nullable: true,
      resolve: (p) => (p.price != null ? p.price.toNumber() : null),
    }),
  }),
});

export const BookingRef = builder.objectRef<BookingWithRelations>("Booking");

BookingRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    startsAt: t.field({
      type: "DateTime",
      resolve: (b) => b.startsAt,
    }),
    durationMinutes: t.exposeInt("durationMinutes"),
    status: t.field({
      type: BookingStatusEnum,
      resolve: (b) => b.status,
    }),
    notes: t.exposeString("notes", { nullable: true }),
    customer: t.field({
      type: BookingCustomerSummaryRef,
      resolve: (b) => b.customer,
    }),
    procedures: t.field({
      type: [BookingProcedureSummaryRef],
      resolve: (b) => b.procedures.map((row) => row.procedure),
    }),
  }),
});

builder.queryField("bookings", (t) =>
  t.field({
    type: [BookingRef],
    args: {
      from: t.arg({ type: "DateTime", required: true }),
      to: t.arg({ type: "DateTime", required: true }),
      take: t.arg.int({ required: false }),
      orderBy: t.arg.string({ required: false }),
    },
    resolve: (_p, args, ctx) =>
      listBookings(ctx, {
        from: args.from,
        to: args.to,
        take: args.take ?? undefined,
        orderBy: args.orderBy === "desc" ? "desc" : "asc",
      }),
  }),
);
