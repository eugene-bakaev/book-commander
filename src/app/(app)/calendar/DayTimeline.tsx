"use client";

import type { BookingRow } from "./CalendarClient";

type Props = {
  bookings: BookingRow[];
  dateStr: string | null;
  onEditBooking: (booking: BookingRow) => void;
  onCreateAtSlot: (startsAtIso: string) => void;
};

export function DayTimeline({ bookings }: Props) {
  return (
    <div data-testid="day-timeline-placeholder" className="rounded border p-4 text-sm text-muted-foreground">
      Day timeline placeholder ({bookings.length} bookings).
    </div>
  );
}
