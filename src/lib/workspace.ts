import { prisma } from "@/lib/prisma";

export async function provisionDefaultWorkspace(userId: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { memberships: true },
    });

    if (user.defaultWorkspaceId && user.memberships.length > 0) {
      return user.defaultWorkspaceId;
    }

    const firstName = user.name?.trim().split(/\s+/)[0];
    const workspaceName = firstName ? `${firstName}'s workspace` : "My workspace";

    const workspace = await tx.workspace.create({ data: { name: workspaceName } });

    await tx.workspaceMembership.create({
      data: { userId: user.id, workspaceId: workspace.id, role: "OWNER" },
    });

    await tx.user.update({
      where: { id: user.id },
      data: { defaultWorkspaceId: workspace.id },
    });

    return workspace.id;
  });
}
