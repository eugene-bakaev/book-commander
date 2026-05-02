import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import type { ErrorCode } from "@/lib/errors-codes";

const ERROR_CODES: ErrorCode[] = [
  "nameRequired", "nameTooLong", "phoneTooLong", "notesTooLong", "priceInvalid",
  "customerNotFound", "customerHasBookings", "procedureNotFound", "procedureHasBookings",
  "bookingNotFound", "bookingNoProcedure", "statusInvalid",
  "durationRequired", "durationInvalid", "startTimeRequired", "startTimeInvalid",
  "customerRequired", "bookingIdRequired",
];

describe("i18n completeness", () => {
  it("every ErrorCode has a non-empty translation in en.json", () => {
    for (const code of ERROR_CODES) {
      const value = (en.errors as Record<string, string>)[code];
      expect(value, `Missing or empty en.errors.${code}`).toBeTruthy();
    }
  });
});
