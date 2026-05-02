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
import type { ActionResult } from "@/app/(app)/procedures/actions";
import { useTranslations } from "next-intl";

type Procedure = { id: string; name: string; price: number | null };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  procedure: Procedure | null;
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
};

export function ProcedureDialog({
  open,
  onOpenChange,
  procedure,
  createAction,
  updateAction,
}: Props) {
  const t = useTranslations("procedures");
  const tCommon = useTranslations("common");
  const tErr = useTranslations("errors");
  const isEdit = procedure !== null;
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
          <DialogTitle>{isEdit ? t("editProcedure") : t("addProcedure")}</DialogTitle>
        </DialogHeader>
        <form ref={formRef} action={formAction} noValidate className="space-y-4">
          {isEdit && <input type="hidden" name="id" value={procedure.id} />}
          <div className="space-y-1.5">
            <Label htmlFor="proc-name">{t("nameLabel")}</Label>
            <Input
              id="proc-name"
              name="name"
              required
              autoFocus
              autoComplete="off"
              defaultValue={procedure?.name ?? ""}
              placeholder={t("namePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="proc-price">{t("priceLabel")}</Label>
            <Input
              id="proc-price"
              name="price"
              type="number"
              min="0"
              step="0.01"
              autoComplete="off"
              defaultValue={procedure?.price ?? ""}
              placeholder={t("pricePlaceholder")}
            />
          </div>
          {state && !state.ok && (
            <p className="text-sm text-destructive">
              {tErr(state.errorCode, state.errorParams ?? {})}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {tCommon("cancel")}
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending ? tCommon("saving") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
