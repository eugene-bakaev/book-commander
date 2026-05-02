import { ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BottomTabBar } from "./BottomTabBar";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { SideNav } from "./SideNav";
import { signOut } from "@/lib/auth";
import { getTranslations } from "next-intl/server";

type Props = {
  workspaceName: string;
  userName: string | null;
  userImage: string | null;
  children: ReactNode;
};

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/sign-in" });
}

export async function AppShell({ workspaceName, userName, userImage, children }: Props) {
  const t = await getTranslations("account");
  const initial = userName?.[0]?.toUpperCase() ?? "?";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4">
        <div className="text-sm font-medium">{workspaceName}</div>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={t("menuLabel")} data-testid="account-menu-trigger">
            <Avatar className="h-8 w-8">
              {userImage ? <AvatarImage src={userImage} alt="" /> : null}
              <AvatarFallback>{initial}</AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <LocaleSwitcher />
            <DropdownMenuSeparator />
            <form action={signOutAction}>
              <button
                type="submit"
                className="group/dropdown-menu-item relative flex w-full cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground hover:bg-accent hover:text-accent-foreground"
              >
                {t("signOut")}
              </button>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="flex flex-1">
        <SideNav />
        <main className="flex-1 pb-20 md:pb-6">{children}</main>
      </div>
      <BottomTabBar />
    </div>
  );
}
