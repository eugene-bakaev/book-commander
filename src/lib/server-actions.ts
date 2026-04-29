import { redirect } from "next/navigation";
import { fromZonedTime } from "date-fns-tz";
import { auth } from "@/lib/auth";
import { buildContext } from "@/graphql/context";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";

export type { GraphQLContext };

export async function getActionContext(): Promise<GraphQLContext> {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}

export function mapKnownErrorToResult(err: unknown): { ok: false; error: string } {
  if (err instanceof ValidationError || err instanceof NotFoundError) {
    return { ok: false, error: err.message };
  }
  throw err;
}

export function parseRequiredString(raw: FormDataEntryValue | null, field: string): string {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  return value;
}

export function parseRequiredInt(raw: FormDataEntryValue | null, field: string): number {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ValidationError(`${field} is invalid`);
  return Math.trunc(n);
}

export function parseRequiredDate(raw: FormDataEntryValue | null, field: string): Date {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ValidationError(`${field} is invalid`);
  return d;
}

// Use for datetime-local inputs: interprets the bare "YYYY-MM-DDTHH:mm" string
// as the user's local timezone rather than UTC, then returns a UTC Date.
export function parseRequiredDateInTz(
  raw: FormDataEntryValue | null,
  field: string,
  tz: string,
): Date {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(`${field} is required`);
  const d = fromZonedTime(value, tz);
  if (Number.isNaN(d.getTime())) throw new ValidationError(`${field} is invalid`);
  return d;
}
