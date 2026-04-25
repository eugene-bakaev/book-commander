import SchemaBuilder from "@pothos/core";
import type { GraphQLContext } from "./context";

export type SchemaTypes = {
  Context: GraphQLContext;
};

export const builder = new SchemaBuilder<SchemaTypes>({});

builder.queryType({});
