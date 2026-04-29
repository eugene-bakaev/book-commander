# GraphQL

The single read path. Server components fetch data through it; the same
endpoint is what a future Capacitor/mobile shell will talk to.

## Stack

- **graphql-yoga** for the HTTP server (mounted at `/api/graphql` via a
  Next.js Route Handler).
- **Pothos** (`@pothos/core`) for code-first schema construction.
- **graphql-request** as the client (used by `serverGraphQLClient()` in
  server components).

There is no GraphQL Codegen, no Apollo Client, no schema file in the
repo — Pothos builds the schema from the type modules at startup, and
the response shapes are typed inline in each consumer page.

## Endpoint

`src/app/api/graphql/route.ts`:

```ts
const yoga = createYoga({
  schema,
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
});

async function handler(req: NextRequest) {
  const session = await auth();
  try {
    const context = await buildContext(session);
    return yoga.handle(req, context as any);
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return new Response(
        JSON.stringify({ errors: [{ message: "Unauthenticated" }] }),
        { status: 401, headers: { "content-type": "application/json" } },
      );
    }
    throw err;
  }
}

export { handler as GET, handler as POST, handler as OPTIONS };
```

Two things to note:

1. **Auth is checked once, in `buildContext`.** Resolvers don't
   re-check.
2. **No session ⇒ HTTP 401.** Consumers (server components) treat the
   absence of a session as "the layout will redirect anyway" so we don't
   bother with a graceful fallback.

## Context

`src/graphql/context.ts`:

```ts
export type GraphQLContext = {
  userId: string;
  workspaceId: string;
  prisma: typeof prisma;
};

export async function buildContext(session: MinimalSession): Promise<GraphQLContext>;
```

`workspaceId` is read from `User.defaultWorkspaceId`. If missing,
`provisionDefaultWorkspace(userId)` is invoked again as a self-heal. This
mirrors the same `getActionContext()` helper used by server actions, so
both write and read paths share one authorization surface.

## Schema layout

```
src/graphql/
  builder.ts          # SchemaBuilder + DateTime scalar
  schema.ts           # imports each type module then builder.toSchema()
  context.ts          # GraphQLContext type + buildContext()
  types/
    User.ts           # type User + Query.me
    Workspace.ts      # type Workspace + Query.currentWorkspace
    Procedure.ts      # type Procedure + Query.procedures
    Customer.ts       # type Customer (+ stats, upcoming, past) + Query.customers, Query.customer
    Booking.ts        # type Booking + BookingStatus enum + summaries + Query.bookings
```

Each `types/X.ts` file:

1. Defines a `builder.objectRef<Shape>("X")` with the *runtime* shape
   the resolver returns (often a Prisma row, sometimes a hand-written
   POJO).
2. Calls `.implement({ fields: (t) => ({ ... }) })`.
3. Optionally adds `builder.queryField("...")` calls to attach
   top-level queries.

`schema.ts` is just side-effect imports:

```ts
import "./types/User";
import "./types/Workspace";
import "./types/Procedure";
import "./types/Customer";
import "./types/Booking";
import { builder } from "./builder";

export const schema = builder.toSchema();
```

## Conventions

### Always go through lib functions

Resolvers are thin pass-throughs:

```ts
builder.queryField("bookings", (t) =>
  t.field({
    type: [BookingRef],
    args: { from: t.arg({ type: "DateTime", required: true }),
            to:   t.arg({ type: "DateTime", required: true }) },
    resolve: (_p, args, ctx) => listBookings(ctx, { from: args.from, to: args.to }),
  }),
);
```

The `ctx` passed in is the same `GraphQLContext` the lib expects, so the
`(ctx, args)` shape is symmetric across the entire app.

### Decimal → Float via `.toNumber()`

Procedure prices are `Decimal(10,2)` in Postgres. Never expose `Decimal`
directly:

```ts
price: t.float({
  nullable: true,
  resolve: (p) => (p.price != null ? p.price.toNumber() : null),
}),
```

### `DateTime` scalar

Single custom scalar, defined once in `src/graphql/builder.ts`:

```ts
builder.scalarType("DateTime", {
  description: "ISO-8601 date-time string serialized as a JS Date.",
  serialize: (value) => (value instanceof Date ? value.toISOString()
                                               : new Date(value as string).toISOString()),
  parseValue: (value) => {
    if (value instanceof Date) return value;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) throw new Error("Invalid DateTime");
    return d;
  },
});
```

Resolvers return `Date` instances; clients see ISO-8601 strings;
queries can pass either ISO strings or `Date.toISOString()` interchangeably.

### Embedded summary types (avoid N+1)

The Calendar page wants `customer.name` and ordered procedure names for
each booking but doesn't need the full `Customer` / `Procedure` shapes.
Rather than materialize top-level objects for every booking, the lib
function `listBookings` includes small relation selects and the GraphQL
type exposes them as embedded summary types:

```ts
const BookingCustomerSummaryRef = builder.objectRef<{ id: string; name: string }>(
  "BookingCustomerSummary",
);
```

This keeps the calendar query a single round trip and avoids per-row
resolvers that would each do a Prisma fetch.

`Booking.procedures` returns an ordered array of
`BookingProcedureSummary` values. Duplicate procedures are preserved
because the underlying `BookingProcedure` rows are ordered entries, not a
unique set.

### No mutations

This is a hard rule (see [AGENTS.md](../AGENTS.md)). Writes go through
server actions. The benefit:

- The single read API surface can later be exposed to a
  Capacitor/mobile shell.
- Writes get to use Next.js's `revalidatePath()` + form-driven UX
  natively.
- We never need optimistic-UI plumbing for a write that the user expects
  to confirm via redirect/refresh.

If you're tempted, find a server action shape instead.

## Querying from server components

`src/lib/graphql-client.ts`:

```ts
export async function serverGraphQLClient(): Promise<GraphQLClient> {
  const headersList = await headers();
  const cookie = headersList.get("cookie") ?? "";
  const host = headersList.get("host") ?? "localhost:3000";
  const proto = headersList.get("x-forwarded-proto") ?? "http";
  return new GraphQLClient(`${proto}://${host}/api/graphql`, {
    headers: cookie ? { cookie } : {},
  });
}
```

Notes:

- The base URL is built from the **incoming request host** so the dev
  server's chosen port Just Works (e.g., when running with a custom
  `--port` flag).
- The incoming `cookie` header is forwarded so `auth()` finds the
  session on the GraphQL handler side.

Pages then:

```ts
const client = await serverGraphQLClient();
const data = await client.request<MyResult>(MY_QUERY, vars);
```

`MyResult` is hand-typed in the same file as the query. If a query and
a type drift apart, the page won't compile — TypeScript catches this
because the result type is what the rest of the page consumes.

## Testing GraphQL

`tests/graphql/<feature>.test.ts` constructs an in-memory Yoga, hands it
the same schema and a context-builder pointed at the user under test,
and asserts on the JSON payload. See `tests/graphql/resolvers.test.ts`
for the canonical pattern. This is fast (no HTTP) and exercises the
schema + resolvers + lib + Prisma stack against the test Postgres.

## Adding a query

Walked through in [WORKFLOW.md](../WORKFLOW.md#add-a-graphql-field). TL;DR:

1. Add lib calculation if needed.
2. Add field to a Pothos type module — `t.field({ type, resolve })`.
3. Update query strings (the `/* GraphQL */` template literals) and
   their TypeScript result types in any consuming page.
4. Extend `tests/graphql/<feature>.test.ts`.
