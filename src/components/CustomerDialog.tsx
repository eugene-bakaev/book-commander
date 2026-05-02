"use client";

import { useActionState, useEffect, useRef } from "react";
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
import type { ActionResult } from "@/app/(app)/customers/actions";
import { useTranslations } from "next-intl";

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: Customer | null;
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
};

export function CustomerDialog({
  open,
  onOpenChange,
  customer,
  createAction,
  updateAction,
}: Props) {
  const t = useTranslations("customers");
  const tCommon = useTranslations("common");
  const tErr = useTranslations("errors");
  const isEdit = customer !== null;
  const action = isEdit ? updateAction : createAction;
  const [state, formAction, isPending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      onOpenChange(false);
      formRef.current?.reset();
    }
  }, [state, onOpenChange]);

  useEffect(() => {
    if (!open) {
      formRef.current?.reset();
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? t("editCustomer") : t("addCustomer")}</DialogTitle>
        </DialogHeader>
        <form ref={formRef} action={formAction} noValidate className="space-y-4">
          {isEdit && <input type="hidden" name="id" value={customer.id} />}
          <div className="space-y-1.5">
            <Label htmlFor="cust-name">{t("nameLabel")}</Label>
            <Input
              id="cust-name"
              name="name"
              required
              autoFocus
              autoComplete="name"
              defaultValue={customer?.name ?? ""}
              placeholder={t("namePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">{t("phoneLabel")}</Label>
            <Input
              id="cust-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              defaultValue={customer?.phone ?? ""}
              placeholder={t("phonePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-notes">{t("notesLabel")}</Label>
            <Textarea
              id="cust-notes"
              name="notes"
              autoComplete="off"
              rows={4}
              defaultValue={customer?.notes ?? ""}
              placeholder={t("notesPlaceholder")}
            />
          </div>
          {state && !state.ok && (
            <p className="text-sm text-destructive">
              {tErr(state.errorCode, state.errorParams ?? {})}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{tCommon("cancel")}</DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending ? tCommon("saving") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
