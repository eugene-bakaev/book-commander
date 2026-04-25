import { createYoga } from "graphql-yoga";
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildContext, UnauthenticatedError } from "@/graphql/context";
import { schema } from "@/graphql/schema";

const yoga = createYoga({
  schema,
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
});

async function handler(req: NextRequest) {
  const session = await auth();
  try {
    const context = await buildContext(session);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return yoga.handle(req, context as any);
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return new Response(JSON.stringify({ errors: [{ message: "Unauthenticated" }] }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }
    throw err;
  }
}

export { handler as GET, handler as POST, handler as OPTIONS };
