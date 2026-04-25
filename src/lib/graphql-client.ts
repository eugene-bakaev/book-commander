import { GraphQLClient } from "graphql-request";
import { headers } from "next/headers";

export async function serverGraphQLClient(): Promise<GraphQLClient> {
  const headersList = await headers();
  const cookie = headersList.get("cookie") ?? "";
  const baseUrl = process.env.AUTH_URL ?? "http://localhost:3000";
  return new GraphQLClient(`${baseUrl}/api/graphql`, {
    headers: cookie ? { cookie } : {},
  });
}
