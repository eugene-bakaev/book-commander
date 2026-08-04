"use client";

import { useMemo, useRef } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { BookingRow } from "./CalendarClient";

const TIMELINE_START_HOUR = 8;
const TIMELINE_END_HOUR = 22;
const HOURS = TIMELINE_END_HOUR - TIMELINE_START_HOUR; // 14
const PX_PER_MIN_MOBILE = 1;
const PX_PER_MIN_DESKTOP = 1.2;
const TIMELINE_TOTAL_MINUTES = HOURS * 60;
const TIMELINE_LABEL_GUTTER_PX = 18;

type Props = {
  bookings: BookingRow[];
  dateStr: string | null;
  tz: string;
  onEditBooking: (booking: BookingRow) => void;
  onCreateAtSlot: (startsAtIso: string) => void;
};

type LaidOutBooking = {
  booking: BookingRow;
  topMin: number;
  durationMin: number;
  clipTop: boolean;
  clipBottom: boolean;
  laneIndex: number;
  laneCount: number;
};

function minutesSinceMidnight(iso: string, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(new Date(iso));

  const hourStr = parts.find((p) => p.type === "hour")?.value || "0";
  const minuteStr = parts.find((p) => p.type === "minute")?.value || "0";
  const hour = parseInt(hourStr, 10);
  const minute = parseInt(minuteStr, 10);
  return (hour === 24 ? 0 : hour) * 60 + minute;
}

/**
 * Pack overlapping bookings into lanes. For each cluster of bookings whose
 * visual rectangles intersect, assign a lane (column) so they render side-by-side.
 */
function layout(bookings: BookingRow[], tz: string): LaidOutBooking[] {
  const TIMELINE_START_MIN = TIMELINE_START_HOUR * 60;
  const TIMELINE_END_MIN = TIMELINE_END_HOUR * 60;

  type Item = {
    booking: BookingRow;
    rawStartMin: number;
    rawEndMin: number;
    topMin: number;
    bottomMin: number;
    clipTop: boolean;
    clipBottom: boolean;
  };

  const items: Item[] = [];
  for (const booking of bookings) {
    if (booking.status === "CANCELLED" || booking.status === "NO_SHOW") continue;
    
    // bookings are already filtered by the DB for the correct day in `tz`
    const rawStartMin = minutesSinceMidnight(booking.startsAt, tz);
    const rawEndMin = rawStartMin + booking.durationMinutes;

    if (rawEndMin <= TIMELINE_START_MIN || rawStartMin >= TIMELINE_END_MIN) continue;

    const topMin = Math.max(rawStartMin, TIMELINE_START_MIN);
    const bottomMin = Math.min(rawEndMin, TIMELINE_END_MIN);
    items.push({
      booking,
      rawStartMin,
      rawEndMin,
      topMin,
      bottomMin,
      clipTop: rawStartMin < TIMELINE_START_MIN,
      clipBottom: rawEndMin > TIMELINE_END_MIN,
    });
  }

  items.sort((a, b) => a.topMin - b.topMin || a.bottomMin - b.bottomMin);

  // Sweep-line lane assignment.
  const lanes: number[] = []; // lanes[i] = bottomMin of the latest item in that lane
  const assigned: { item: Item; laneIndex: number }[] = [];
  for (const item of items) {
    let placed = false;
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i]! <= item.topMin) {
        lanes[i] = item.bottomMin;
        assigned.push({ item, laneIndex: i });
        placed = true;
        break;
      }
    }
    if (!placed) {
      lanes.push(item.bottomMin);
      assigned.push({ item, laneIndex: lanes.length - 1 });
    }
  }

  // Compute clusters: connected components by overlap.
  const clusterIdById = new Map<string, number>();
  let nextCluster = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    let cluster = clusterIdById.get(it.booking.id);
    for (let j = i + 1; j < items.length; j++) {
      const other = items[j]!;
      if (other.topMin >= it.bottomMin) break;
      const otherCluster = clusterIdById.get(other.booking.id);
      if (cluster == null && otherCluster == null) {
        cluster = nextCluster++;
        clusterIdById.set(it.booking.id, cluster);
        clusterIdById.set(other.booking.id, cluster);
      } else if (cluster != null && otherCluster == null) {
        clusterIdById.set(other.booking.id, cluster);
      } else if (cluster == null && otherCluster != null) {
        cluster = otherCluster;
        clusterIdById.set(it.booking.id, cluster);
      }
    }
    if (cluster == null) {
      cluster = nextCluster++;
      clusterIdById.set(it.booking.id, cluster);
    }
  }

  const laneCountByCluster = new Map<number, number>();
  for (const a of assigned) {
    const c = clusterIdById.get(a.item.booking.id)!;
    laneCountByCluster.set(c, Math.max(laneCountByCluster.get(c) ?? 1, a.laneIndex + 1));
  }

  return assigned.map(({ item, laneIndex }) => {
    const c = clusterIdById.get(item.booking.id)!;
    return {
      booking: item.booking,
      topMin: item.topMin - TIMELINE_START_MIN,
      durationMin: item.bottomMin - item.topMin,
      clipTop: item.clipTop,
      clipBottom: item.clipBottom,
      laneIndex,
      laneCount: laneCountByCluster.get(c) ?? 1,
    };
  });
}

function statusColors(status: BookingRow["status"]): string {
  switch (status) {
    case "SCHEDULED":
      return "bg-blue-50 border-l-4 border-blue-500 text-blue-950";
    case "COMPLETED":
      return "bg-emerald-50 border-l-4 border-emerald-500 text-emerald-950";
    case "CANCELLED":
      return "bg-gray-100 border-l-4 border-gray-400 text-gray-500 line-through opacity-60";
    case "NO_SHOW":
      return "bg-red-50 border-l-4 border-red-400 text-red-700 line-through opacity-70";
  }
}

function procedureLabel(booking: BookingRow): string {
  return booking.procedures.map((p) => p.name).join(" + ");
}

function bookingTotal(booking: BookingRow): number {
  return booking.procedures.reduce((acc, p) => acc + (p.price ?? 0), 0);
}

export function DayTimeline({ bookings, dateStr, tz, onEditBooking, onCreateAtSlot }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fmt = useFormatter();
  const t = useTranslations("calendar");

  const layouts = useMemo(
    () => (dateStr ? layout(bookings, tz) : []),
    [bookings, dateStr, tz],
  );

  if (!dateStr) {
    return (
      <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
        {t("loading")}
      </div>
    );
  }

  const inactive = bookings.filter(
    (b) => b.status === "CANCELLED" || b.status === "NO_SHOW",
  );

  function pxPerMin() {
    if (typeof window === "undefined") return PX_PER_MIN_MOBILE;
    return window.matchMedia("(min-width: 768px)").matches
      ? PX_PER_MIN_DESKTOP
      : PX_PER_MIN_MOBILE;
  }

  function onTimelineClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!containerRef.current) return;
    const target = e.target as HTMLElement;
    // Ignore clicks that originated on a booking block.
    if (target.closest("[data-booking-id]")) return;

    const rect = containerRef.current.getBoundingClientRect();
    const offsetY = e.clientY - rect.top - TIMELINE_LABEL_GUTTER_PX;
    const plotHeight = TIMELINE_TOTAL_MINUTES * pxPerMin();
    if (offsetY < 0 || offsetY >= plotHeight) return;

    const minute =
      TIMELINE_START_HOUR * 60 + Math.round((offsetY / pxPerMin()) / 15) * 15;
    if (minute < TIMELINE_START_HOUR * 60 || minute >= TIMELINE_END_HOUR * 60) return;

    const [y, mo, d] = dateStr!.split("-").map(Number);
    const dt = new Date(y!, mo! - 1, d!, Math.floor(minute / 60), minute % 60, 0, 0);
    onCreateAtSlot(dt.toISOString());
  }

  return (
    <div className="space-y-3">
      {inactive.length > 0 && (
        <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
          <strong className="block text-foreground">
            {t("inactiveHeader", { count: inactive.length })}
          </strong>
          <ul className="mt-1 space-y-0.5">
            {inactive.map((b) => (
              <li
                key={b.id}
                className="flex cursor-pointer items-center justify-between gap-2 hover:text-foreground"
                onClick={() => onEditBooking(b)}
                data-testid="booking-block"
                data-booking-id={b.id}
              >
                <span className="line-through">
                  {fmt.dateTime(new Date(b.startsAt), {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {b.customer.name} · {procedureLabel(b)}
                </span>
                <span className="rounded bg-background px-1.5 py-0.5 text-[10px] uppercase">
                  {b.status === "CANCELLED" ? t("statusCancelled") : t("statusNoShow")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        ref={containerRef}
        onClick={onTimelineClick}
        data-timeline-frame
        data-testid="timeline-empty"
        role="button"
        tabIndex={0}
        className="relative cursor-pointer select-none rounded-lg border bg-background [--timeline-label-gutter:18px] [--timeline-px-per-minute:1px] md:[--timeline-px-per-minute:1.2px]"
        style={{
          height: `calc(${TIMELINE_TOTAL_MINUTES} * var(--timeline-px-per-minute) + var(--timeline-label-gutter) * 2)`,
        }}
      >
        <div data-day-timeline className="absolute inset-0">
          {Array.from({ length: HOURS + 1 }).map((_, i) => {
            const hour = TIMELINE_START_HOUR + i;
            const topMinutes = i * 60;
            return (
              <div
                key={hour}
                className="absolute left-0 right-0"
                style={{
                  top: `calc(var(--timeline-label-gutter) + ${topMinutes} * var(--timeline-px-per-minute))`,
                }}
              >
                <div className="absolute left-0 w-12 -translate-y-1/2 pr-2 text-right text-xs text-muted-foreground md:w-14">
                  {String(hour).padStart(2, "0")}:00
                </div>
                <div className="ml-12 border-t border-muted md:ml-14" />
              </div>
            );
          })}
            <div className="absolute inset-y-0 right-0 left-12 md:left-14">
              {layouts.map(({ booking, topMin, durationMin, clipTop, clipBottom, laneIndex, laneCount }) => {
                const widthPct = 100 / laneCount;
                const leftPct = laneIndex * widthPct;
                const total = bookingTotal(booking);
                return (
                  <button
                    key={booking.id}
                    type="button"
                    data-testid="booking-block"
                    data-booking-id={booking.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditBooking(booking);
                    }}
                    className={`absolute overflow-hidden rounded px-2 py-1 text-left text-xs leading-tight ${statusColors(booking.status)} flex flex-col`}
                    style={{
                      top: `calc(var(--timeline-label-gutter) + ${topMin} * var(--timeline-px-per-minute))`,
                      height: `max(calc(${durationMin} * var(--timeline-px-per-minute)), 18px)`,
                      left: `${leftPct}%`,
                      width: `calc(${widthPct}% - 0.25rem)`,
                    }}
                  >
                    <div className="font-medium flex justify-between gap-2 w-full shrink-0">
                      <span className="truncate">
                        {clipTop && "↑ "}
                        {fmt.dateTime(new Date(booking.startsAt), {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {total > 0 && <span className="shrink-0">{total} ₴</span>}
                    </div>
                    <div className="truncate w-full shrink-0">{booking.customer.name}</div>
                    <div className="truncate text-[11px] opacity-80 w-full min-h-0">
                      {procedureLabel(booking)}
                      {clipBottom && " ↓"}
                    </div>
                  </button>
                );
              })}
            </div>
        </div>
      </div>
    </div>
  );
}
