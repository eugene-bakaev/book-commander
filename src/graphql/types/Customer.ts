import { builder } from "../builder";
import {
  type CustomerStats,
  getCustomer,
  getCustomerStats,
  listCustomerPastBookings,
  listCustomerUpcomingBookings,
  listCustomers,
} from "@/lib/customers";
import { BookingRef } from "./Booking";

const CustomerRef = builder.objectRef<{
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
}>("Customer");

const CustomerStatsRef = builder.objectRef<CustomerStats>("CustomerStats");
CustomerStatsRef.implement({
  fields: (t) => ({
    totalBookings: t.exposeInt("totalBookings"),
    completedBookings: t.exposeInt("completedBookings"),
    noShowBookings: t.exposeInt("noShowBookings"),
    cancelledBookings: t.exposeInt("cancelledBookings"),
    pastBookingsCount: t.exposeInt("pastBookingsCount"),
    lastVisit: t.field({
      type: "DateTime",
      nullable: true,
      resolve: (s) => s.lastVisit,
    }),
    nextVisit: t.field({
      type: "DateTime",
      nullable: true,
      resolve: (s) => s.nextVisit,
    }),
    totalSpent: t.exposeFloat("totalSpent"),
  }),
});

CustomerRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    phone: t.exposeString("phone", { nullable: true }),
    notes: t.exposeString("notes", { nullable: true }),
    stats: t.field({
      type: CustomerStatsRef,
      resolve: (c, _a, ctx) => getCustomerStats(ctx, c.id),
    }),
    upcomingBookings: t.field({
      type: [BookingRef],
      args: {
        take: t.arg.int({ required: false, defaultValue: 20 }),
      },
      resolve: (c, args, ctx) =>
        listCustomerUpcomingBookings(ctx, c.id, { take: Math.min(args.take ?? 20, 200) }),
    }),
    pastBookings: t.field({
      type: [BookingRef],
      args: {
        skip: t.arg.int({ required: false, defaultValue: 0 }),
        take: t.arg.int({ required: false, defaultValue: 20 }),
      },
      resolve: (c, args, ctx) =>
        listCustomerPastBookings(ctx, c.id, {
          skip: args.skip ?? 0,
          take: Math.min(args.take ?? 20, 200),
        }),
    }),
  }),
});

builder.queryField("customers", (t) =>
  t.field({
    type: [CustomerRef],
    resolve: (_p, _a, ctx) => listCustomers(ctx),
  }),
);

builder.queryField("customer", (t) =>
  t.field({
    type: CustomerRef,
    nullable: true,
    args: {
      id: t.arg.id({ required: true }),
    },
    resolve: (_p, args, ctx) => getCustomer(ctx, String(args.id)),
  }),
);
