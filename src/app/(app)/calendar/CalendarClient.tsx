"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DayTimeline } from "./DayTimeline";
import { BookingDialog } from "@/components/BookingDialog";
import type { ActionResult, deleteBookingAction } from "./actions";
import {
  createCustomerAction,
} from "@/app/(app)/customers/actions";
import {
  createProcedureAction,
} from "@/app/(app)/procedures/actions";

type Status = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export type BookingRow = {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: Status;
  notes: string | null;
  customer: { id: string; name: string };
  procedures: { id: string; name: string; price: number | null }[];
};

type Props = {
  date: string | null;
  tz: string;
  bookings: BookingRow[];
  customers: { id: string; name: string }[];
  procedures: { id: string; name: string }[];
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  deleteAction: typeof deleteBookingAction;
  initialCustomerId: string | null;
};

function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y!, m! - 1, d! + deltaDays);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}


export function CalendarClient({
  date,
  tz,
  bookings,
  customers,
  procedures,
  createAction,
  updateAction,
  deleteAction,
  initialCustomerId,
}: Props) {
  const router = useRouter();
  const fmt = useFormatter();
  const t = useTranslations("calendar");
  const [dialogOpen, setDialogOpen] = useState(() => !!initialCustomerId);
  const [editing, setEditing] = useState<BookingRow | null>(null);
  const [prefillStartsAt, setPrefillStartsAt] = useState<string | null>(null);
  const [prefillCustomerId, setPrefillCustomerId] = useState<string | null>(
    () => initialCustomerId,
  );

  // First mount: set `tz` cookie and push today's date to the URL.
  useEffect(() => {
    if (date == null) {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      document.cookie = `tz=${encodeURIComponent(browserTz)}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
      router.replace(`/calendar?date=${todayDateStr()}`);
    } else if (tz !== Intl.DateTimeFormat().resolvedOptions().timeZone) {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      if (browserTz && browserTz !== tz) {
        document.cookie = `tz=${encodeURIComponent(browserTz)}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
        router.refresh();
      }
    }
  }, [date, tz, router]);

  const dateLabel = useMemo(
    () =>
      date
        ? fmt.dateTime(new Date(date + "T12:00:00"), {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "",
    [date, fmt],
  );

  function navigate(deltaDays: number) {
    if (!date) return;
    router.push(`/calendar?date=${shiftDateStr(date, deltaDays)}`);
  }

  function navigateToday() {
    router.push(`/calendar?date=${todayDateStr()}`);
  }

  function onDateInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.value) router.push(`/calendar?date=${e.target.value}`);
  }

  function openAdd(prefill?: string) {
    setEditing(null);
    setPrefillStartsAt(prefill ?? null);
    setDialogOpen(true);
  }

  function openEdit(booking: BookingRow) {
    setEditing(booking);
    setPrefillStartsAt(null);
    setDialogOpen(true);
  }

  const handleOpenChange = useCallback((open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setEditing(null);
      setPrefillStartsAt(null);
      setPrefillCustomerId(null);
    }
  }, []);

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <Button size="sm" onClick={() => openAdd()} data-testid="booking-add">
          {t("addBooking")}
        </Button>
      </header>

      <div className="mt-4 flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(-1)}
          data-testid="calendar-prev"
        >
          {t("prev")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={navigateToday}
          data-testid="calendar-today"
        >
          {t("today")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(1)}
          data-testid="calendar-next"
        >
          {t("next")}
        </Button>
        <label className="ml-auto cursor-pointer text-sm font-medium" data-testid="calendar-date-label">
          {dateLabel}
          <input
            type="date"
            className="ml-2 cursor-pointer bg-transparent"
            value={date ?? ""}
            onChange={onDateInputChange}
          />
        </label>
      </div>

      <div className="mt-4">
        <DayTimeline
          bookings={bookings}
          dateStr={date}
          tz={tz}
          onEditBooking={openEdit}
          onCreateAtSlot={(startsAtIso) => openAdd(startsAtIso)}
        />
      </div>

      <BookingDialog
        key={`${editing?.id ?? "new"}-${dialogOpen ? "open" : "closed"}`}
        open={dialogOpen}
        onOpenChange={handleOpenChange}
        booking={editing}
        prefillStartsAt={prefillStartsAt}
        prefillCustomerId={prefillCustomerId}
        customers={customers}
        procedures={procedures}
        createAction={createAction}
        updateAction={updateAction}
        deleteAction={deleteAction}
        createCustomerAction={createCustomerAction}
        createProcedureAction={createProcedureAction}
      />
    </>
  );
}
