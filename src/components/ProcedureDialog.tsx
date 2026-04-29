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
          <DialogTitle>{isEdit ? "Edit procedure" : "Add procedure"}</DialogTitle>
        </DialogHeader>
        <form ref={formRef} action={formAction} noValidate className="space-y-4">
          {isEdit && <input type="hidden" name="id" value={procedure.id} />}
          <div className="space-y-1.5">
            <Label htmlFor="proc-name">Procedure name</Label>
            <Input
              id="proc-name"
              name="name"
              required
              autoFocus
              autoComplete="off"
              defaultValue={procedure?.name ?? ""}
              placeholder="e.g. Manicure"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="proc-price">Procedure price (optional)</Label>
            <Input
              id="proc-price"
              name="price"
              type="number"
              min="0"
              step="0.01"
              autoComplete="off"
              defaultValue={procedure?.price ?? ""}
              placeholder="e.g. 500"
            />
          </div>
          {state && !state.ok && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
