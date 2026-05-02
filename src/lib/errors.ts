import type { ErrorCode } from "@/lib/errors-codes";

export class ValidationError extends Error {
  override name = "ValidationError";
  constructor(
    public readonly code: ErrorCode,
    public readonly params?: Record<string, string | number>,
  ) {
    super(code);
  }
}

export class NotFoundError extends Error {
  override name = "NotFoundError";
  constructor(
    public readonly code: ErrorCode,
    public readonly params?: Record<string, string | number>,
  ) {
    super(code);
  }
}
