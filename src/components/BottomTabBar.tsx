"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Users, ListTodo, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

export function BottomTabBar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const tabs = [
    { href: "/dashboard", label: t("dashboard"), icon: LayoutDashboard },
    { href: "/calendar", label: t("calendar"), icon: Calendar },
    { href: "/customers", label: t("customers"), icon: Users },
    { href: "/procedures", label: t("procedures"), icon: ListTodo },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-stretch border-t bg-background md:hidden"
      aria-label={t("primaryNav")}
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 text-xs",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
