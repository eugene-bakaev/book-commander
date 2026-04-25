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

describe("procedures query", () => {
  it("returns empty array for a fresh user", async () => {
    const user = await prisma.user.create({ data: { email: "gql-empty@test.com", name: "Empty" } });
    await provisionDefaultWorkspace(user.id);
    const body = await querySchema("{ procedures { id name price } }", user.id);
    expect(body.errors).toBeUndefined();
    expect((body.data as Record<string, unknown>)["procedures"]).toEqual([]);
  });

  it("returns only procedures scoped to the user's workspace", async () => {
    const user = await prisma.user.create({ data: { email: "gql-scoped@test.com", name: "Scoped" } });
    const wsId = await provisionDefaultWorkspace(user.id);

    await prisma.procedure.create({ data: { workspaceId: wsId, name: "Mine", price: 25 } });
    await prisma.procedure.create({ data: { workspaceId: wsId, name: "Also Mine" } });

    const other = await prisma.user.create({ data: { email: "gql-other@test.com" } });
    const otherWs = await provisionDefaultWorkspace(other.id);
    await prisma.procedure.create({ data: { workspaceId: otherWs, name: "Not Mine" } });

    const body = await querySchema("{ procedures { name price } }", user.id);
    expect(body.errors).toBeUndefined();
    const procs = (body.data as Record<string, unknown>)["procedures"] as Array<{ name: string; price: number | null }>;
    expect(procs).toHaveLength(2);
    expect(procs.map((p) => p.name)).toContain("Mine");
    expect(procs.map((p) => p.name)).toContain("Also Mine");
    expect(procs.map((p) => p.name)).not.toContain("Not Mine");
    const mine = procs.find((p) => p.name === "Mine")!;
    expect(mine.price).toBe(25);
    const alsoMine = procs.find((p) => p.name === "Also Mine")!;
    expect(alsoMine.price).toBeNull();
  });
});
