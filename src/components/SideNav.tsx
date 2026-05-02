"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Users, ListTodo, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

export function SideNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const items = [
    { href: "/dashboard", label: t("dashboard"), icon: LayoutDashboard },
    { href: "/calendar", label: t("calendar"), icon: Calendar },
    { href: "/customers", label: t("customers"), icon: Users },
    { href: "/procedures", label: t("procedures"), icon: ListTodo },
  ];
  return (
    <aside
      className="hidden w-56 shrink-0 border-r md:flex md:flex-col md:gap-1 md:py-4"
      aria-label={t("primaryNav")}
    >
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "mx-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm",
              active
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </aside>
  );
}
