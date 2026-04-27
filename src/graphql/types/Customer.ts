import { builder } from "../builder";
import { type CustomerStats, getCustomerStats, listCustomers } from "@/lib/customers";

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
  }),
});

builder.queryField("customers", (t) =>
  t.field({
    type: [CustomerRef],
    resolve: (_p, _a, ctx) => listCustomers(ctx),
  }),
);
