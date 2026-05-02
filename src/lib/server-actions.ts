import { redirect } from "next/navigation";
import { fromZonedTime } from "date-fns-tz";
import { auth } from "@/lib/auth";
import { buildContext } from "@/graphql/context";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ErrorCode } from "@/lib/errors-codes";

export type { GraphQLContext };

export type ActionErrorResult = {
  ok: false;
  errorCode: ErrorCode;
  errorParams?: Record<string, string | number>;
};

export async function getActionContext(): Promise<GraphQLContext> {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}

export function mapKnownErrorToResult(err: unknown): ActionErrorResult {
  if (err instanceof ValidationError || err instanceof NotFoundError) {
    return { ok: false, errorCode: err.code, errorParams: err.params };
  }
  throw err;
}

export function parseRequiredString(raw: FormDataEntryValue | null, code: ErrorCode): string {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(code);
  return value;
}

export function parseRequiredInt(
  raw: FormDataEntryValue | null,
  requiredCode: ErrorCode,
  invalidCode: ErrorCode,
): number {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(requiredCode);
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ValidationError(invalidCode);
  return Math.trunc(n);
}

export function parseRequiredDate(
  raw: FormDataEntryValue | null,
  requiredCode: ErrorCode,
  invalidCode: ErrorCode,
): Date {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(requiredCode);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ValidationError(invalidCode);
  return d;
}

// Use for datetime-local inputs: interprets the bare "YYYY-MM-DDTHH:mm" string
// as the user's local timezone rather than UTC, then returns a UTC Date.
export function parseRequiredDateInTz(
  raw: FormDataEntryValue | null,
  requiredCode: ErrorCode,
  invalidCode: ErrorCode,
  tz: string,
): Date {
  const value = raw == null ? "" : String(raw);
  if (!value) throw new ValidationError(requiredCode);
  const d = fromZonedTime(value, tz);
  if (Number.isNaN(d.getTime())) throw new ValidationError(invalidCode);
  return d;
}
