import { describe, expect, it } from "vitest";
import { createYoga } from "graphql-yoga";
import { schema } from "@/graphql/schema";
import { buildContext } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function querySchema(query: string, userId: string | null) {
  const yoga = createYoga({
    schema,
    context: () => buildContext(userId ? { user: { id: userId } } : null),
  });
  const res = await yoga.fetch("http://local/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}

describe("GraphQL resolvers", () => {
  it("me returns the current user", async () => {
    const user = await prisma.user.create({
      data: { email: "me@example.com", name: "Me Example", image: "https://img/1" },
    });
    await provisionDefaultWorkspace(user.id);

    const { body } = await querySchema("{ me { id email name image } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as Record<string, unknown>).me).toMatchObject({
      id: user.id,
      email: "me@example.com",
      name: "Me Example",
      image: "https://img/1",
    });
  });

  it("currentWorkspace returns the user's default workspace", async () => {
    const user = await prisma.user.create({
      data: { email: "ws@example.com", name: "Workspace User" },
    });
    const workspaceId = await provisionDefaultWorkspace(user.id);

    const { body } = await querySchema("{ currentWorkspace { id name } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as Record<string, unknown>).currentWorkspace).toMatchObject({
      id: workspaceId,
      name: "Workspace's workspace",
    });
  });
});
