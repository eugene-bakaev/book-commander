import { getTranslations } from "next-intl/server";

type BookingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

type Props = {
  startsAt: string;
  status: BookingStatus;
  procedureName: string;
  customerName?: string;
  todayStr: string;
  testId: string;
};

export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatBookingTime(startsAt: string, todayStr: string): string {
  const d = new Date(startsAt);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (dateStr(d) === todayStr) return time;
  const datePart = d.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${datePart} · ${time}`;
}

export function statusBadgeClass(status: BookingStatus): string {
  switch (status) {
    case "SCHEDULED":  return "bg-blue-100 text-blue-800";
    case "COMPLETED":  return "bg-emerald-100 text-emerald-800";
    case "CANCELLED":  return "bg-gray-100 text-gray-500";
    case "NO_SHOW":    return "bg-red-100 text-red-700";
  }
}

export async function BookingRow({
  startsAt,
  status,
  procedureName,
  customerName,
  todayStr,
  testId,
}: Props) {
  const t = await getTranslations("calendar");

  function statusLabel(s: BookingStatus): string {
    switch (s) {
      case "SCHEDULED": return t("statusScheduled");
      case "COMPLETED": return t("statusCompleted");
      case "CANCELLED": return t("statusCancelled");
      case "NO_SHOW":   return t("statusNoShow");
    }
  }

  return (
    <li
      data-testid={testId}
      className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm"
    >
      <div className="flex items-center gap-4">
        <span className="w-28 font-mono text-xs tabular-nums text-muted-foreground">
          {formatBookingTime(startsAt, todayStr)}
        </span>
        <div>
          {customerName != null && (
            <>
              <span className="font-medium">{customerName}</span>
              <span className="text-muted-foreground"> · </span>
            </>
          )}
          <span className={customerName != null ? "text-muted-foreground" : "font-medium"}>
            {procedureName}
          </span>
        </div>
      </div>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(status)}`}
      >
        {statusLabel(status)}
      </span>
    </li>
  );
}
