import SchemaBuilder from "@pothos/core";
import type { GraphQLContext } from "./context";

export type SchemaTypes = {
  Context: GraphQLContext;
  Scalars: {
    DateTime: { Input: Date; Output: Date };
  };
};

export const builder = new SchemaBuilder<SchemaTypes>({});

builder.queryType({});

builder.scalarType("DateTime", {
  description: "ISO-8601 date-time string serialized as a JS Date.",
  serialize: (value) => (value instanceof Date ? value.toISOString() : new Date(value as string).toISOString()),
  parseValue: (value) => {
    if (value instanceof Date) return value;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
      throw new Error("Invalid DateTime");
    }
    return d;
  },
});
