"use client";

import { useLocale } from "next-intl";
import { setLocaleAction } from "@/lib/locale-action";
import type { Locale } from "@/lib/i18n";
import { SUPPORTED_LOCALES } from "@/lib/i18n";

export function LocaleSwitcher() {
  const locale = useLocale() as Locale;
  return (
    <div className="flex items-center gap-1 px-1.5 py-1">
      {SUPPORTED_LOCALES.map((loc) => (
        <button
          key={loc}
          type="button"
          onClick={() => setLocaleAction(loc)}
          className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
            locale === loc
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
          }`}
        >
          {loc.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
