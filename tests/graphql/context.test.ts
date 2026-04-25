import { describe, expect, it } from "vitest";
import { buildContext, UnauthenticatedError } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

describe("buildContext", () => {
  it("throws UnauthenticatedError when no session is provided", async () => {
    await expect(buildContext(null)).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("returns { userId, workspaceId, prisma } for a valid session", async () => {
    const user = await prisma.user.create({
      data: { email: "ctx@example.com", name: "Ctx User" },
    });
    const workspaceId = await provisionDefaultWorkspace(user.id);

    const ctx = await buildContext({ user: { id: user.id } });
    expect(ctx.userId).toBe(user.id);
    expect(ctx.workspaceId).toBe(workspaceId);
    expect(ctx.prisma).toBe(prisma);
  });

  it("repairs a user whose defaultWorkspaceId is missing", async () => {
    const user = await prisma.user.create({
      data: { email: "orphan@example.com", name: "Orphan" },
    });

    const ctx = await buildContext({ user: { id: user.id } });
    expect(ctx.workspaceId).toBeDefined();

    const reloaded = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(reloaded.defaultWorkspaceId).toBe(ctx.workspaceId);
  });
});
