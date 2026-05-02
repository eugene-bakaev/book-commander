import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import uk from "@/messages/uk.json";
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

  it("every en.json key has a non-empty counterpart in uk.json", () => {
    function checkKeys(enObj: Record<string, unknown>, ukObj: Record<string, unknown>, path: string) {
      for (const key of Object.keys(enObj)) {
        const fullPath = path ? `${path}.${key}` : key;
        const ukVal = ukObj[key];
        if (typeof enObj[key] === "object") {
          expect(ukVal, `uk.json missing namespace ${fullPath}`).toBeDefined();
          checkKeys(
            enObj[key] as Record<string, unknown>,
            (ukVal ?? {}) as Record<string, unknown>,
            fullPath,
          );
        } else {
          expect(ukVal, `uk.json missing or empty key ${fullPath}`).toBeTruthy();
        }
      }
    }
    checkKeys(en as Record<string, unknown>, uk as Record<string, unknown>, "");
  });
});
