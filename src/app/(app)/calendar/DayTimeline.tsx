"use client";

import { useMemo, useRef } from "react";
import type { BookingRow } from "./CalendarClient";

const TIMELINE_START_HOUR = 8;
const TIMELINE_END_HOUR = 22;
const HOURS = TIMELINE_END_HOUR - TIMELINE_START_HOUR; // 14
const PX_PER_MIN_MOBILE = 1;
const PX_PER_MIN_DESKTOP = 1.2;
const TIMELINE_HEIGHT_MOBILE = HOURS * 60 * PX_PER_MIN_MOBILE; // 840
const TIMELINE_HEIGHT_DESKTOP = HOURS * 60 * PX_PER_MIN_DESKTOP; // 1008

type Props = {
  bookings: BookingRow[];
  dateStr: string | null;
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

function minutesSinceMidnightLocal(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function startOfDateInLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 0, 0, 0, 0);
}

/**
 * Pack overlapping bookings into lanes. For each cluster of bookings whose
 * visual rectangles intersect, assign a lane (column) so they render side-by-side.
 */
function layout(bookings: BookingRow[], dateStr: string): LaidOutBooking[] {
  const dayStart = startOfDateInLocal(dateStr);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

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
    const start = new Date(booking.startsAt);
    if (start >= dayEnd || start < dayStart) {
      const same = start.getFullYear() === dayStart.getFullYear() &&
        start.getMonth() === dayStart.getMonth() &&
        start.getDate() === dayStart.getDate();
      if (!same) continue;
    }
    const rawStartMin = minutesSinceMidnightLocal(booking.startsAt);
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

export function DayTimeline({ bookings, dateStr, onEditBooking, onCreateAtSlot }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  const layouts = useMemo(
    () => (dateStr ? layout(bookings, dateStr) : []),
    [bookings, dateStr],
  );

  if (!dateStr) {
    return (
      <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
        Loading calendar…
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
    const offsetY = e.clientY - rect.top;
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
            Cancelled / No-show ({inactive.length})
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
                  {new Date(b.startsAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {b.customer.name} · {procedureLabel(b)}
                </span>
                <span className="rounded bg-background px-1.5 py-0.5 text-[10px] uppercase">
                  {b.status === "CANCELLED" ? "Cancelled" : "No-show"}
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
        className="relative cursor-pointer select-none rounded-lg border bg-background"
        style={{
          height: `${TIMELINE_HEIGHT_MOBILE}px`,
        }}
      >
        <style>{`
          @media (min-width: 768px) {
            [data-timeline-frame] { height: ${TIMELINE_HEIGHT_DESKTOP}px !important; }
          }
        `}</style>
        <div data-day-timeline className="absolute inset-0">
          {Array.from({ length: HOURS + 1 }).map((_, i) => {
            const hour = TIMELINE_START_HOUR + i;
            const topMobile = i * 60 * PX_PER_MIN_MOBILE;
            const isClosingTick = i === HOURS;
            return (
              <div
                key={hour}
                className="absolute left-0 right-0"
                style={{ top: `${topMobile}px` }}
              >
                <div
                  className="absolute left-0 w-12 pr-2 text-right text-xs text-muted-foreground md:w-14"
                  style={
                    isClosingTick
                      ? { transform: "translateY(calc(-100% - 2px))" }
                      : undefined
                  }
                >
                  {String(hour).padStart(2, "0")}:00
                </div>
                <div className="ml-12 border-t border-muted md:ml-14" />
              </div>
            );
          })}
          {layouts.map(({ booking, topMin, durationMin, clipTop, clipBottom, laneIndex, laneCount }) => {
            const top = topMin * PX_PER_MIN_MOBILE;
            const height = Math.max(durationMin * PX_PER_MIN_MOBILE, 18);
            const widthPct = 100 / laneCount;
            const leftPct = laneIndex * widthPct;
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
                className={`absolute overflow-hidden rounded px-2 py-1 text-left text-xs leading-tight ${statusColors(booking.status)}`}
                style={{
                  top: `${top}px`,
                  height: `${height}px`,
                  left: `calc(3rem + ${leftPct}% * 0.92)`,
                  width: `calc(${widthPct}% * 0.92 - 0.5rem)`,
                }}
              >
                <div className="font-medium">
                  {clipTop && "↑ "}
                  {new Date(booking.startsAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
                <div className="truncate">{booking.customer.name}</div>
                <div className="truncate text-[11px] opacity-80">
                  {procedureLabel(booking)}
                  {clipBottom && " ↓"}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
