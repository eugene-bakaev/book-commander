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
          <DialogTitle>{isEdit ? "Edit customer" : "Add customer"}</DialogTitle>
        </DialogHeader>
        <form ref={formRef} action={formAction} noValidate className="space-y-4">
          {isEdit && <input type="hidden" name="id" value={customer.id} />}
          <div className="space-y-1.5">
            <Label htmlFor="cust-name">Customer name</Label>
            <Input
              id="cust-name"
              name="name"
              required
              autoFocus
              autoComplete="name"
              defaultValue={customer?.name ?? ""}
              placeholder="e.g. Jane Doe"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">Customer phone (optional)</Label>
            <Input
              id="cust-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              defaultValue={customer?.phone ?? ""}
              placeholder="e.g. +1 555 0100"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-notes">Customer notes (optional)</Label>
            <Textarea
              id="cust-notes"
              name="notes"
              autoComplete="off"
              rows={4}
              defaultValue={customer?.notes ?? ""}
              placeholder="e.g. Allergic to acrylic"
            />
          </div>
          {state && !state.ok && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
