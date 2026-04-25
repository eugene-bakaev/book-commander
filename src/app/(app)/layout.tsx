import { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    include: { defaultWorkspace: true },
  });

  const workspaceName = user.defaultWorkspace?.name ?? "My workspace";

  return (
    <AppShell
      workspaceName={workspaceName}
      userName={user.name}
      userImage={user.image}
    >
      {children}
    </AppShell>
  );
}
