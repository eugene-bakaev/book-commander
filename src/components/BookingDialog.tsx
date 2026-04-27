"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DeleteBookingButton } from "@/components/DeleteBookingButton";
import { ConflictBanner } from "@/components/booking/ConflictBanner";
import { InlineCreatePanel } from "@/components/booking/InlineCreatePanel";
import type {
  ActionResult,
  deleteBookingAction,
} from "@/app/(app)/calendar/actions";
import type { ActionResult as CustomerActionResult } from "@/app/(app)/customers/actions";
import type { ActionResult as ProcedureActionResult } from "@/app/(app)/procedures/actions";
import type { BookingRow } from "@/app/(app)/calendar/CalendarClient";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  booking: BookingRow | null;
  prefillStartsAt: string | null;
  prefillCustomerId: string | null;
  customers: { id: string; name: string }[];
  procedures: { id: string; name: string }[];
  createAction: (
    prev: ActionResult | null,
    formData: FormData,
  ) => Promise<ActionResult>;
  updateAction: (
    prev: ActionResult | null,
    formData: FormData,
  ) => Promise<ActionResult>;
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

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function defaultDatetimeLocal(): string {
  const d = new Date();
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return toDatetimeLocalValue(d.toISOString());
}

export function BookingDialog({
  open,
  onOpenChange,
  booking,
  prefillStartsAt,
  prefillCustomerId,
  customers,
  procedures,
  createAction,
  updateAction,
  deleteAction,
  createCustomerAction,
  createProcedureAction,
}: Props) {
  const router = useRouter();
  const isEdit = booking !== null;
  const action = isEdit ? updateAction : createAction;
  const [state, formAction, isPending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [confirmedConflictsTimestamp, setConfirmedConflictsTimestamp] =
    useState(0);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [showNewProcedure, setShowNewProcedure] = useState(false);

  const startsAtValue = useMemo(() => {
    if (booking) return toDatetimeLocalValue(booking.startsAt);
    if (prefillStartsAt) return toDatetimeLocalValue(prefillStartsAt);
    return defaultDatetimeLocal();
  }, [booking, prefillStartsAt]);

  const showConflictBanner =
    !!state &&
    state.ok &&
    state.conflicts.length > 0 &&
    confirmedConflictsTimestamp === 0;

  // Close on success when there are no conflicts (or user confirmed them).
  // DOM reset only here — React state resets via handleOpenChange below.
  useEffect(() => {
    if (!state) return;
    if (!state.ok) return;
    if (state.conflicts.length === 0 || confirmedConflictsTimestamp > 0) {
      onOpenChange(false);
      formRef.current?.reset();
    }
  }, [state, confirmedConflictsTimestamp, onOpenChange]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        setShowNewCustomer(false);
        setShowNewProcedure(false);
        setConfirmedConflictsTimestamp(0);
        formRef.current?.reset();
      }
      onOpenChange(next);
    },
    [onOpenChange],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit booking" : "Add booking"}</DialogTitle>
        </DialogHeader>
        {showConflictBanner && state.ok && (
          <ConflictBanner
            conflicts={state.conflicts}
            onConfirm={() => setConfirmedConflictsTimestamp(Date.now())}
          />
        )}
        <form ref={formRef} action={formAction} noValidate className="space-y-4">
          {isEdit && <input type="hidden" name="id" value={booking.id} />}

          {/* Customer select */}
          <div className="space-y-1.5">
            <Label htmlFor="bk-customer">Customer</Label>
            {!showNewCustomer ? (
              <div className="flex gap-2">
                <select
                  id="bk-customer"
                  name="customerId"
                  required
                  defaultValue={booking?.customer.id ?? prefillCustomerId ?? ""}
                  data-testid="booking-customer-select"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                >
                  <option value="" disabled>
                    Choose a customer&hellip;
                  </option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewCustomer(true)}
                  data-testid="booking-new-customer-toggle"
                >
                  + New
                </Button>
              </div>
            ) : (
              <InlineCreatePanel
                label="New customer name"
                placeholder="e.g. Walk-in"
                saveLabel="Save customer"
                testIdPrefix="booking-new-customer"
                action={createCustomerAction}
                onSaved={() => {
                  setShowNewCustomer(false);
                  router.refresh();
                }}
                onCancel={() => setShowNewCustomer(false)}
              />
            )}
          </div>

          {/* Procedure select */}
          <div className="space-y-1.5">
            <Label htmlFor="bk-procedure">Procedure</Label>
            {!showNewProcedure ? (
              <div className="flex gap-2">
                <select
                  id="bk-procedure"
                  name="procedureId"
                  required
                  defaultValue={booking?.procedure.id ?? ""}
                  data-testid="booking-procedure-select"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                >
                  <option value="" disabled>
                    Choose a procedure&hellip;
                  </option>
                  {procedures.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewProcedure(true)}
                  data-testid="booking-new-procedure-toggle"
                >
                  + New
                </Button>
              </div>
            ) : (
              <InlineCreatePanel
                label="New procedure name"
                placeholder="e.g. Quick polish"
                saveLabel="Save procedure"
                testIdPrefix="booking-new-procedure"
                action={createProcedureAction}
                onSaved={() => {
                  setShowNewProcedure(false);
                  router.refresh();
                }}
                onCancel={() => setShowNewProcedure(false)}
              />
            )}
          </div>

          {/* Start time + duration */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bk-startsat">Start time</Label>
              <Input
                id="bk-startsat"
                name="startsAt"
                type="datetime-local"
                required
                defaultValue={startsAtValue}
                data-testid="booking-startsat"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bk-duration">Duration (min)</Label>
              <Input
                id="bk-duration"
                name="durationMinutes"
                type="number"
                min={5}
                max={1440}
                step={5}
                required
                defaultValue={booking?.durationMinutes ?? 60}
                data-testid="booking-duration"
              />
            </div>
          </div>

          {/* Status (edit mode only) */}
          {isEdit && (
            <div className="space-y-1.5">
              <Label htmlFor="bk-status">Status</Label>
              <select
                id="bk-status"
                name="status"
                defaultValue={booking?.status ?? "SCHEDULED"}
                data-testid="booking-status"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
              >
                <option value="SCHEDULED">Scheduled</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="NO_SHOW">No-show</option>
              </select>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="bk-notes">Notes (optional)</Label>
            <Textarea
              id="bk-notes"
              name="notes"
              rows={3}
              defaultValue={booking?.notes ?? ""}
              data-testid="booking-notes"
            />
          </div>

          {state && !state.ok && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}

          <DialogFooter>
            {isEdit && (
              <DeleteBookingButton
                id={booking.id}
                customerName={booking.customer.name}
                deleteAction={deleteAction}
                onDeleted={() => onOpenChange(false)}
              />
            )}
            <DialogClose render={<Button variant="outline" type="button" />}>
              Cancel
            </DialogClose>
            <Button
              type="submit"
              disabled={isPending}
              data-testid="booking-save"
            >
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
