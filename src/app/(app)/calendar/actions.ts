"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import type { BookingStatus } from "@prisma/client";
import {
  getActionContext,
  mapKnownErrorToResult,
  parseRequiredDateInTz,
  parseRequiredInt,
  parseRequiredString,
} from "@/lib/server-actions";
import type { ActionErrorResult } from "@/lib/server-actions";
import { fallbackTz } from "@/lib/calendar-tz";
import { ValidationError } from "@/lib/errors";
import { createBooking, deleteBooking, updateBooking } from "@/lib/bookings";

export type ConflictSummary = {
  id: string;
  startsAt: string;
  durationMinutes: number;
};

export type ActionResult =
  | { ok: true; conflicts: ConflictSummary[] }
  | ActionErrorResult;

function parseStatus(raw: FormDataEntryValue | null): BookingStatus | undefined {
  const value = raw == null ? "" : String(raw);
  if (value === "") return undefined;
  if (
    value === "SCHEDULED" ||
    value === "COMPLETED" ||
    value === "CANCELLED" ||
    value === "NO_SHOW"
  ) {
    return value;
  }
  throw new ValidationError("statusInvalid");
}

function parseProcedureIds(formData: FormData): string[] {
  const ids = formData
    .getAll("procedureIds")
    .map((value) => String(value).trim())
    .filter(Boolean);
  if (ids.length === 0) throw new ValidationError("bookingNoProcedure");
  return ids;
}

export async function createBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const tz = (await cookies()).get("tz")?.value ?? fallbackTz();
    const customerId = parseRequiredString(formData.get("customerId"), "customerRequired");
    const procedureIds = parseProcedureIds(formData);
    const startsAt = parseRequiredDateInTz(formData.get("startsAt"), "startTimeRequired", "startTimeInvalid", tz);
    const durationMinutes = parseRequiredInt(formData.get("durationMinutes"), "durationRequired", "durationInvalid");
    const notes = String(formData.get("notes") ?? "");
    const status = parseStatus(formData.get("status"));

    const { conflicts } = await createBooking(await getActionContext(), {
      customerId,
      procedureIds,
      startsAt,
      durationMinutes,
      notes,
      status,
    });
    revalidatePath("/calendar");
    return {
      ok: true,
      conflicts: conflicts.map((c) => ({
        id: c.id,
        startsAt: c.startsAt.toISOString(),
        durationMinutes: c.durationMinutes,
      })),
    };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function updateBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const tz = (await cookies()).get("tz")?.value ?? fallbackTz();
    const id = parseRequiredString(formData.get("id"), "bookingIdRequired");
    const customerId = parseRequiredString(formData.get("customerId"), "customerRequired");
    const procedureIds = parseProcedureIds(formData);
    const startsAt = parseRequiredDateInTz(formData.get("startsAt"), "startTimeRequired", "startTimeInvalid", tz);
    const durationMinutes = parseRequiredInt(formData.get("durationMinutes"), "durationRequired", "durationInvalid");
    const notes = String(formData.get("notes") ?? "");
    const status = parseStatus(formData.get("status"));

    const { conflicts } = await updateBooking(await getActionContext(), id, {
      customerId,
      procedureIds,
      startsAt,
      durationMinutes,
      notes,
      status,
    });
    revalidatePath("/calendar");
    return {
      ok: true,
      conflicts: conflicts.map((c) => ({
        id: c.id,
        startsAt: c.startsAt.toISOString(),
        durationMinutes: c.durationMinutes,
      })),
    };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function deleteBookingAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteBooking(await getActionContext(), id);
  revalidatePath("/calendar");
}
