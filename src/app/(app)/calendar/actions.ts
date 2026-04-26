"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BookingStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { buildContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { createBooking, deleteBooking, updateBooking } from "@/lib/bookings";

async function getCtx() {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}

export type ConflictSummary = {
  id: string;
  startsAt: string;
  durationMinutes: number;
};

export type ActionResult =
  | { ok: true; conflicts: ConflictSummary[] }
  | { ok: false; error: string };

function toErrorResult(err: unknown): ActionResult {
  if (err instanceof ValidationError || err instanceof NotFoundError) {
    return { ok: false, error: err.message };
  }
  throw err;
}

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
  throw new ValidationError("Invalid status");
}

function parseRequiredDate(raw: FormDataEntryValue | null, field: string): Date {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ValidationError(`${field} is invalid`);
  return d;
}

function parseRequiredInt(raw: FormDataEntryValue | null, field: string): number {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ValidationError(`${field} is invalid`);
  return Math.trunc(n);
}

function parseRequiredString(raw: FormDataEntryValue | null, field: string): string {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  return value;
}

export async function createBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const customerId = parseRequiredString(formData.get("customerId"), "Customer");
    const procedureId = parseRequiredString(formData.get("procedureId"), "Procedure");
    const startsAt = parseRequiredDate(formData.get("startsAt"), "Start time");
    const durationMinutes = parseRequiredInt(formData.get("durationMinutes"), "Duration");
    const notes = String(formData.get("notes") ?? "");
    const status = parseStatus(formData.get("status"));

    const { conflicts } = await createBooking(await getCtx(), {
      customerId,
      procedureId,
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
    return toErrorResult(e);
  }
}

export async function updateBookingAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = parseRequiredString(formData.get("id"), "Booking id");
    const customerId = parseRequiredString(formData.get("customerId"), "Customer");
    const procedureId = parseRequiredString(formData.get("procedureId"), "Procedure");
    const startsAt = parseRequiredDate(formData.get("startsAt"), "Start time");
    const durationMinutes = parseRequiredInt(formData.get("durationMinutes"), "Duration");
    const notes = String(formData.get("notes") ?? "");
    const status = parseStatus(formData.get("status"));

    const { conflicts } = await updateBooking(await getCtx(), id, {
      customerId,
      procedureId,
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
    return toErrorResult(e);
  }
}

export async function deleteBookingAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteBooking(await getCtx(), id);
  revalidatePath("/calendar");
}
