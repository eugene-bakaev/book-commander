import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import type { Session } from "next-auth";

export class UnauthenticatedError extends Error {
  constructor() {
    super("Unauthenticated");
    this.name = "UnauthenticatedError";
  }
}

export type GraphQLContext = {
  userId: string;
  workspaceId: string;
  prisma: typeof prisma;
};

type MinimalSession = Pick<Session, "user"> | null;

export async function buildContext(session: MinimalSession): Promise<GraphQLContext> {
  if (!session?.user?.id) throw new UnauthenticatedError();
  const userId = session.user.id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { defaultWorkspaceId: true },
  });
  if (!user) throw new UnauthenticatedError();

  const workspaceId = user.defaultWorkspaceId ?? (await provisionDefaultWorkspace(userId));

  return { userId, workspaceId, prisma };
}
