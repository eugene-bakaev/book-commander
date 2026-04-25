import { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { serverGraphQLClient } from "@/lib/graphql-client";
import { AppShell } from "@/components/AppShell";

type MeResult = {
  me: { name: string | null; image: string | null };
  currentWorkspace: { name: string };
};

const ME_QUERY = /* GraphQL */ `
  query Me {
    me { name image }
    currentWorkspace { name }
  }
`;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");

  const client = await serverGraphQLClient();
  const data = await client.request<MeResult>(ME_QUERY);

  return (
    <AppShell
      workspaceName={data.currentWorkspace.name}
      userName={data.me.name}
      userImage={data.me.image}
    >
      {children}
    </AppShell>
  );
}
