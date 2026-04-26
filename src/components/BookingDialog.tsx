"use client";

import type { BookingRow } from "@/app/(app)/calendar/CalendarClient";
import type {
  ActionResult,
  deleteBookingAction,
} from "@/app/(app)/calendar/actions";
import type { ActionResult as CustomerActionResult } from "@/app/(app)/customers/actions";
import type { ActionResult as ProcedureActionResult } from "@/app/(app)/procedures/actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  booking: BookingRow | null;
  prefillStartsAt: string | null;
  customers: { id: string; name: string }[];
  procedures: { id: string; name: string }[];
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  deleteAction: typeof deleteBookingAction;
  createCustomerAction: (
    prev: CustomerActionResult | null,
    formData: FormData,
  ) => Promise<CustomerActionResult>;
  createProcedureAction: (
    prev: ProcedureActionResult | null,
    formData: FormData,
  ) => Promise<ProcedureActionResult>;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function BookingDialog(_props: Props) {
  return null;
}
