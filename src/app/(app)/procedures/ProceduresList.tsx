"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { ProcedureDialog } from "@/components/ProcedureDialog";
import { DeleteProcedureButton } from "@/components/DeleteProcedureButton";
import type { ActionResult, deleteProcedureAction } from "./actions";
import { useTranslations } from "next-intl";

type Procedure = { id: string; name: string; price: number | null };

type Props = {
  procedures: Procedure[];
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  deleteAction: typeof deleteProcedureAction;
};

const currencyFmt = new Intl.NumberFormat("uk-UA", {
  style: "currency",
  currency: "UAH",
});

export function ProceduresList({
  procedures,
  createAction,
  updateAction,
  deleteAction,
}: Props) {
  const t = useTranslations("procedures");
  const tCommon = useTranslations("common");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Procedure | null>(null);

  function openAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(procedure: Procedure) {
    setEditing(procedure);
    setDialogOpen(true);
  }

  const handleOpenChange = useCallback((open: boolean) => {
    setDialogOpen(open);
    if (!open) setEditing(null);
  }, []);

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <Button size="sm" onClick={openAdd} data-testid="procedure-add">
          {t("addProcedure")}
        </Button>
      </div>

      {procedures.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-muted-foreground">{t("noProcedures")}</p>
          <Button onClick={openAdd} data-testid="procedure-add-empty">
            {t("addFirst")}
          </Button>
        </div>
      ) : (
        <ul className="mt-4 divide-y rounded-lg border">
          {procedures.map((p) => (
            <li
              key={p.id}
              className="flex min-h-12 items-center justify-between px-4 py-2"
              data-testid="procedure-row"
            >
              <div className="flex flex-1 items-center gap-4">
                <span className="font-medium" data-testid="procedure-name">
                  {p.name}
                </span>
                <span className="text-sm text-muted-foreground" data-testid="procedure-price">
                  {p.price != null ? currencyFmt.format(p.price) : "—"}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEdit(p)}
                  data-testid="procedure-edit"
                >
                  {tCommon("edit")}
                </Button>
                <DeleteProcedureButton id={p.id} name={p.name} deleteAction={deleteAction} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <ProcedureDialog
        key={editing?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={handleOpenChange}
        procedure={editing}
        createAction={createAction}
        updateAction={updateAction}
      />
    </>
  );
}
