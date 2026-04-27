"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Users, ListTodo, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/procedures", label: "Procedures", icon: ListTodo },
];

export function SideNav() {
  const pathname = usePathname();
  return (
    <aside
      className="hidden w-56 shrink-0 border-r md:flex md:flex-col md:gap-1 md:py-4"
      aria-label="Primary"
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
