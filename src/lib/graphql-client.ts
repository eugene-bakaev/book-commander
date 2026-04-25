import { GraphQLClient } from "graphql-request";
import { headers } from "next/headers";

export async function serverGraphQLClient(): Promise<GraphQLClient> {
  const headersList = await headers();
  const cookie = headersList.get("cookie") ?? "";
  // Use the incoming request host for server-to-server calls so the URL
  // stays correct regardless of which port the dev/test server runs on.
  const host = headersList.get("host") ?? "localhost:3000";
  const proto = headersList.get("x-forwarded-proto") ?? "http";
  const baseUrl = `${proto}://${host}`;
  return new GraphQLClient(`${baseUrl}/api/graphql`, {
    headers: cookie ? { cookie } : {},
  });
}
