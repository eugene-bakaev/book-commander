"use client";

import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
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
import { Button } from "@/components/ui/button";
import type { deleteCustomerAction } from "@/app/(app)/customers/actions";

type Props = {
  id: string;
  name: string;
  deleteAction: typeof deleteCustomerAction;
};

export function DeleteCustomerButton({ id, name, deleteAction }: Props) {
  const formId = `delete-customer-${id}`;

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" data-testid="customer-delete" />}>
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently remove this customer. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form id={formId} action={deleteAction}>
          <input type="hidden" name="id" value={id} />
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogPrimitive.Close
            render={<Button type="submit" form={formId} variant="destructive" />}
          >
            Delete
          </AlertDialogPrimitive.Close>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
