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
import { useTranslations } from "next-intl";

type Props = {
  id: string;
  name: string;
  deleteAction: typeof deleteCustomerAction;
};

export function DeleteCustomerButton({ id, name, deleteAction }: Props) {
  const formId = `delete-customer-${id}`;
  const t = useTranslations("customers");
  const tCommon = useTranslations("common");

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" data-testid="customer-delete" />}>
        {tCommon("delete")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deleteTitle", { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("deleteWarn")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form id={formId} action={deleteAction}>
          <input type="hidden" name="id" value={id} />
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
          <AlertDialogPrimitive.Close
            render={<Button type="submit" form={formId} variant="destructive" />}
          >
            {tCommon("delete")}
          </AlertDialogPrimitive.Close>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
