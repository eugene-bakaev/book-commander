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
import { Combobox } from "@/components/ui/combobox";
import type {
  ActionResult,
  deleteBookingAction,
} from "@/app/(app)/calendar/actions";
import type { ActionResult as CustomerActionResult } from "@/app/(app)/customers/actions";
import type { ActionResult as ProcedureActionResult } from "@/app/(app)/procedures/actions";
import type { BookingRow } from "@/app/(app)/calendar/CalendarClient";
import { useTranslations } from "next-intl";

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

type ProcedureRow = {
  key: string;
  procedureId: string;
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

function initialProcedureRows(booking: BookingRow | null): ProcedureRow[] {
  const rows = booking?.procedures.map((procedure, index) => ({
    key: `${booking.id}-${index}`,
    procedureId: procedure.id,
  }));
  return rows && rows.length > 0 ? rows : [{ key: "new-0", procedureId: "" }];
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
  const t = useTranslations("calendar");
  const tCommon = useTranslations("common");
  const tCustomers = useTranslations("customers");
  const tProc = useTranslations("procedures");
  const tErr = useTranslations("errors");
  const router = useRouter();
  const isEdit = booking !== null;
  const action = isEdit ? updateAction : createAction;
  const [state, formAction, isPending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [confirmedConflictsTimestamp, setConfirmedConflictsTimestamp] =
    useState(0);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [showNewProcedure, setShowNewProcedure] = useState(false);
  const [procedureRows, setProcedureRows] = useState<ProcedureRow[]>(() =>
    initialProcedureRows(booking),
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    booking?.customer.id ?? prefillCustomerId ?? "",
  );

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
        setProcedureRows(initialProcedureRows(booking));
        setSelectedCustomerId(booking?.customer.id ?? prefillCustomerId ?? "");
        formRef.current?.reset();
      }
      onOpenChange(next);
    },
    [booking, prefillCustomerId, onOpenChange],
  );

  function addProcedureRow() {
    setProcedureRows((rows) => [
      ...rows,
      { key: `new-${Date.now()}-${rows.length}`, procedureId: "" },
    ]);
  }

  function updateProcedureRow(key: string, procedureId: string) {
    setProcedureRows((rows) =>
      rows.map((row) => (row.key === key ? { ...row, procedureId } : row)),
    );
  }

  function removeProcedureRow(key: string) {
    setProcedureRows((rows) => {
      const next = rows.filter((row) => row.key !== key);
      return next.length > 0 ? next : [{ key: `new-${Date.now()}`, procedureId: "" }];
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? t("editBooking") : t("addBooking")}</DialogTitle>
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
            <Label htmlFor="bk-customer">{t("customer")}</Label>
            {!showNewCustomer ? (
              <div className="flex gap-2 w-full min-w-0">
                <div className="flex-1 min-w-0">
                  <Combobox
                    id="bk-customer"
                    required
                    options={customers.map((c) => ({
                      value: c.id,
                      label: c.name,
                    }))}
                    value={selectedCustomerId}
                    onChange={setSelectedCustomerId}
                    placeholder={t("chooseCustomer")}
                    data-testid="booking-customer-select"
                    aria-label={t("customer")}
                    name="customerId"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewCustomer(true)}
                  data-testid="booking-new-customer-toggle"
                >
                  {t("newCustomer")}
                </Button>
              </div>
            ) : (
              <InlineCreatePanel
                label={tCustomers("nameLabel")}
                placeholder={tCustomers("namePlaceholder")}
                saveLabel={tCommon("save")}
                testIdPrefix="booking-new-customer"
                autoComplete="name"
                action={createCustomerAction}
                onSaved={() => {
                  setShowNewCustomer(false);
                  router.refresh();
                }}
                onCancel={() => setShowNewCustomer(false)}
              />
            )}
          </div>

          {/* Procedure repeat rows */}
          <div className="space-y-1.5">
            <Label>{t("procedures")}</Label>
            {!showNewProcedure ? (
              <div className="space-y-2">
                {procedureRows.map((row, index) => (
                  <div key={row.key} className="flex gap-2">
                    <div className="flex-1 min-w-0">
                      <Combobox
                        required
                        options={procedures.map((p) => ({
                          value: p.id,
                          label: p.name,
                        }))}
                        value={row.procedureId}
                        onChange={(val) => updateProcedureRow(row.key, val)}
                        placeholder={t("chooseProcedure")}
                        data-testid={
                          index === 0
                            ? "booking-procedure-select"
                            : "booking-procedure-select-extra"
                        }
                        aria-label={t("procedureN", { n: index + 1 })}
                        name="procedureIds"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => removeProcedureRow(row.key)}
                      disabled={procedureRows.length === 1}
                      data-testid="booking-procedure-remove-row"
                    >
                      {tCommon("remove")}
                    </Button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addProcedureRow}
                    data-testid="booking-procedure-add-row"
                  >
                    {t("addProcedure")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowNewProcedure(true)}
                    data-testid="booking-new-procedure-toggle"
                  >
                    {t("newProcedure")}
                  </Button>
                </div>
              </div>
            ) : (
              <InlineCreatePanel
                label={tProc("nameLabel")}
                placeholder={tProc("namePlaceholder")}
                saveLabel={tCommon("save")}
                testIdPrefix="booking-new-procedure"
                autoComplete="off"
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
              <Label htmlFor="bk-startsat">{t("startTime")}</Label>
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
              <Label htmlFor="bk-duration">{t("duration")}</Label>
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
              <Label htmlFor="bk-status">{t("status")}</Label>
              <select
                id="bk-status"
                name="status"
                defaultValue={booking?.status ?? "SCHEDULED"}
                data-testid="booking-status"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
              >
                <option value="SCHEDULED">{t("statusScheduled")}</option>
                <option value="COMPLETED">{t("statusCompleted")}</option>
                <option value="CANCELLED">{t("statusCancelled")}</option>
                <option value="NO_SHOW">{t("statusNoShow")}</option>
              </select>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="bk-notes">{t("notes")}</Label>
            <Textarea
              id="bk-notes"
              name="notes"
              rows={3}
              defaultValue={booking?.notes ?? ""}
              data-testid="booking-notes"
            />
          </div>

          {state && !state.ok && (
            <p className="text-sm text-destructive">
              {tErr(state.errorCode, state.errorParams ?? {})}
            </p>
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
              {tCommon("cancel")}
            </DialogClose>
            <Button
              type="submit"
              disabled={isPending}
              data-testid="booking-save"
            >
              {isPending ? tCommon("saving") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
