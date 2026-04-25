import { describe, expect, it } from "vitest";
import { createYoga } from "graphql-yoga";
import { schema } from "@/graphql/schema";
import { buildContext } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function querySchema(doc: string, userId: string) {
  const yoga = createYoga({
    schema,
    context: () => buildContext({ user: { id: userId } }),
  });
  const res = await yoga.fetch("http://local/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: doc }),
  });
  return res.json() as Promise<Record<string, unknown>>;
}

describe("customers query", () => {
  it("returns empty array for a fresh user", async () => {
    const user = await prisma.user.create({ data: { email: "gql-cust-empty@test.com", name: "Empty" } });
    await provisionDefaultWorkspace(user.id);
    const body = await querySchema("{ customers { id name phone notes } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as Record<string, unknown>)["customers"]).toEqual([]);
  });

  it("returns only customers scoped to the user's workspace", async () => {
    const user = await prisma.user.create({ data: { email: "gql-cust-scoped@test.com", name: "Scoped" } });
    const wsId = await provisionDefaultWorkspace(user.id);

    await prisma.customer.create({ data: { workspaceId: wsId, name: "Mine", phone: "111" } });
    await prisma.customer.create({ data: { workspaceId: wsId, name: "Also Mine" } });

    const other = await prisma.user.create({ data: { email: "gql-cust-other@test.com" } });
    const otherWs = await provisionDefaultWorkspace(other.id);
    await prisma.customer.create({ data: { workspaceId: otherWs, name: "Not Mine" } });

    const body = await querySchema("{ customers { name phone notes } }", user.id);
    expect(body.errors).toBeUndefined();
    const custs = (body.data as Record<string, unknown>)["customers"] as Array<{
      name: string;
      phone: string | null;
      notes: string | null;
    }>;
    expect(custs).toHaveLength(2);
    expect(custs.map((c) => c.name)).toContain("Mine");
    expect(custs.map((c) => c.name)).toContain("Also Mine");
    expect(custs.map((c) => c.name)).not.toContain("Not Mine");
    const mine = custs.find((c) => c.name === "Mine")!;
    expect(mine.phone).toBe("111");
    expect(mine.notes).toBeNull();
  });
});
