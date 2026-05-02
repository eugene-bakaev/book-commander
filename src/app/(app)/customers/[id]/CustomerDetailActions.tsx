"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CustomerDialog } from "@/components/CustomerDialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type {
  ActionResult,
  createCustomerAction,
  deleteCustomerWithResultAction,
  updateCustomerAction,
} from "@/app/(app)/customers/actions";
import { useTranslations } from "next-intl";

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
};

type Props = {
  customer: Customer;
  createAction: typeof createCustomerAction;
  updateAction: typeof updateCustomerAction;
  deleteAction: typeof deleteCustomerWithResultAction;
};

export function CustomerDetailActions({
  customer,
  createAction,
  updateAction,
  deleteAction,
}: Props) {
  const t = useTranslations("customers");
  const tCommon = useTranslations("common");
  const tErr = useTranslations("errors");
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteState, deleteFormAction, deletePending] = useActionState(
    deleteAction,
    null as ActionResult | null,
  );

  useEffect(() => {
    if (deleteState?.ok) {
      router.replace("/customers");
    }
  }, [deleteState, router]);

  const handleEditOpen = useCallback((open: boolean) => setEditOpen(open), []);

  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setEditOpen(true)}
          data-testid="customer-edit-button"
        >
          {tCommon("edit")}
        </Button>
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                data-testid="customer-delete-button"
              />
            }
          >
            {tCommon("delete")}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteTitle", { name: customer.name })}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("deleteWarn")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form action={deleteFormAction}>
              <input type="hidden" name="id" value={customer.id} />
              {deleteState && !deleteState.ok && (
                <p
                  className="mb-3 text-sm text-destructive"
                  data-testid="customer-delete-error"
                >
                  {tErr(deleteState.errorCode, deleteState.errorParams ?? {})}
                </p>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={deletePending}
                >
                  {deletePending ? tCommon("deleting") : tCommon("delete")}
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <CustomerDialog
        key={customer.id}
        open={editOpen}
        onOpenChange={handleEditOpen}
        customer={customer}
        createAction={createAction}
        updateAction={updateAction}
      />
    </>
  );
}
