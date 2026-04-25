import { builder } from "../builder";
import { listProcedures } from "@/lib/procedures";
import type { Decimal } from "@prisma/client/runtime/library";

const ProcedureRef = builder.objectRef<{
  id: string;
  name: string;
  price: Decimal | null;
}>("Procedure");

ProcedureRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    price: t.float({
      nullable: true,
      resolve: (p) => (p.price != null ? p.price.toNumber() : null),
    }),
  }),
});

builder.queryField("procedures", (t) =>
  t.field({
    type: [ProcedureRef],
    resolve: (_p, _a, ctx) => listProcedures(ctx),
  }),
);
