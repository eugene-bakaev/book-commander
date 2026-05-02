"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { ConflictSummary } from "@/app/(app)/calendar/actions";

type Props = {
  conflicts: ConflictSummary[];
  onConfirm: () => void;
};

export function ConflictBanner({ conflicts, onConfirm }: Props) {
  const fmt = useFormatter();
  const t = useTranslations("calendar");
  return (
    <div
      data-testid="booking-conflict-banner"
      className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
    >
      <p className="font-medium">&#9888; {t("conflictTitle")}</p>
      <ul className="mt-1 space-y-0.5 text-xs">
        {conflicts.map((c) => {
          const start = new Date(c.startsAt);
          const startLabel = fmt.dateTime(start, {
            hour: "2-digit",
            minute: "2-digit",
          });
          return (
            <li key={c.id}>
              {t("conflictOverlap", { time: startLabel, duration: c.durationMinutes })}
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-xs">
        {t("conflictHint")}
      </p>
      <div className="mt-2">
        <Button
          type="button"
          size="sm"
          data-testid="booking-conflict-confirm"
          onClick={onConfirm}
        >
          {t("conflictAck")}
        </Button>
      </div>
    </div>
  );
}
