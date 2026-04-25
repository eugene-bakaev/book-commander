import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function makeUser(overrides: Partial<{ name: string; email: string }> = {}) {
  return prisma.user.create({
    data: {
      email: overrides.email ?? `${Math.random().toString(36).slice(2)}@example.com`,
      name: overrides.name ?? null,
    },
  });
}

describe("provisionDefaultWorkspace", () => {
  it("creates a workspace, membership, and sets defaultWorkspaceId", async () => {
    const user = await makeUser({ name: "Alice Example" });

    await provisionDefaultWorkspace(user.id);

    const reloaded = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { memberships: { include: { workspace: true } } },
    });

    expect(reloaded.memberships).toHaveLength(1);
    expect(reloaded.memberships[0]!.role).toBe("OWNER");
    expect(reloaded.memberships[0]!.workspace.name).toBe("Alice's workspace");
    expect(reloaded.defaultWorkspaceId).toBe(reloaded.memberships[0]!.workspaceId);
  });

  it("falls back to 'My workspace' when user has no name", async () => {
    const user = await makeUser({ name: undefined });

    await provisionDefaultWorkspace(user.id);

    const ws = await prisma.workspace.findFirstOrThrow({
      where: { memberships: { some: { userId: user.id } } },
    });
    expect(ws.name).toBe("My workspace");
  });

  it("is idempotent — running twice creates exactly one workspace", async () => {
    const user = await makeUser({ name: "Bob" });

    await provisionDefaultWorkspace(user.id);
    await provisionDefaultWorkspace(user.id);

    const count = await prisma.workspace.count({
      where: { memberships: { some: { userId: user.id } } },
    });
    expect(count).toBe(1);
  });
});
