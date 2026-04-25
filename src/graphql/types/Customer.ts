import { builder } from "../builder";
import { listCustomers } from "@/lib/customers";

const CustomerRef = builder.objectRef<{
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
}>("Customer");

CustomerRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    phone: t.exposeString("phone", { nullable: true }),
    notes: t.exposeString("notes", { nullable: true }),
  }),
});

builder.queryField("customers", (t) =>
  t.field({
    type: [CustomerRef],
    resolve: (_p, _a, ctx) => listCustomers(ctx),
  }),
);
