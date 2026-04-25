export class ValidationError extends Error {
  override name = "ValidationError";
  constructor(message: string) {
    super(message);
  }
}

export class NotFoundError extends Error {
  override name = "NotFoundError";
  constructor(message: string) {
    super(message);
  }
}
