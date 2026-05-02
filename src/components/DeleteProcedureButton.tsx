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
import type { deleteProcedureAction } from "@/app/(app)/procedures/actions";
import { useTranslations } from "next-intl";

type Props = {
  id: string;
  name: string;
  deleteAction: typeof deleteProcedureAction;
};

export function DeleteProcedureButton({ id, name, deleteAction }: Props) {
  const formId = `delete-${id}`;
  const t = useTranslations("procedures");
  const tCommon = useTranslations("common");

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" data-testid="procedure-delete" />}>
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
            render={
              <Button type="submit" form={formId} variant="destructive" />
            }
          >
            {tCommon("delete")}
          </AlertDialogPrimitive.Close>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
