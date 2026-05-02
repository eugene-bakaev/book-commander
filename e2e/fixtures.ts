import { test as base, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type SignInOptions = { locale?: "en" | "uk" };

type Fixtures = {
  signInAs: (email: string, name: string, options?: SignInOptions) => Promise<{ userId: string; workspaceId: string }>;
};

async function provisionTestUser(email: string, name: string) {
  const user = await prisma.user.upsert({
    where: { email },
    update: { name },
    create: { email, name },
  });

  // Inline provisionDefaultWorkspace logic to avoid importing TS source
  const workspaceId = await prisma.$transaction(async (tx) => {
    const freshUser = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { memberships: true },
    });

    if (freshUser.defaultWorkspaceId && freshUser.memberships.length > 0) {
      return freshUser.defaultWorkspaceId;
    }

    const firstName = freshUser.name?.trim().split(/\s+/)[0];
    const workspaceName = firstName ? `${firstName}'s workspace` : "My workspace";

    const workspace = await tx.workspace.create({ data: { name: workspaceName } });

    await tx.workspaceMembership.create({
      data: { userId: freshUser.id, workspaceId: workspace.id, role: "OWNER" },
    });

    await tx.user.update({
      where: { id: freshUser.id },
      data: { defaultWorkspaceId: workspace.id },
    });

    return workspace.id;
  });

  return { userId: user.id, workspaceId };
}

export const test = base.extend<Fixtures>({
  signInAs: async ({ context }, use) => {
    await use(async (email, name, options) => {
      const { userId, workspaceId } = await provisionTestUser(email, name);

      const sessionToken = randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + 1000 * 60 * 60 * 24);
      await prisma.session.create({
        data: { sessionToken, userId, expires },
      });

      const cookies: { name: string; value: string; domain: string; path: string; httpOnly?: boolean; sameSite?: "Lax" | "None" | "Strict"; expires?: number }[] = [
        {
          name: "authjs.session-token",
          value: sessionToken,
          domain: "localhost",
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
          expires: Math.floor(expires.getTime() / 1000),
        },
      ];

      if (options?.locale) {
        cookies.push({
          name: "locale",
          value: options.locale,
          domain: "localhost",
          path: "/",
          sameSite: "Lax",
          expires: Math.floor(expires.getTime() / 1000),
        });
      }

      await context.addCookies(cookies);

      return { userId, workspaceId };
    });
  },
});

export { expect };
