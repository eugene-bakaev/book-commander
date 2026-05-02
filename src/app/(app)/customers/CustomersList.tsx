"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { CustomerDialog } from "@/components/CustomerDialog";
import { DeleteCustomerButton } from "@/components/DeleteCustomerButton";
import type { ActionResult, deleteCustomerAction } from "./actions";
import { useTranslations } from "next-intl";

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
};

type Props = {
  customers: Customer[];
  createAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  updateAction: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  deleteAction: typeof deleteCustomerAction;
};

export function CustomersList({
  customers,
  createAction,
  updateAction,
  deleteAction,
}: Props) {
  const t = useTranslations("customers");
  const tCommon = useTranslations("common");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  function openAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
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
        <Button size="sm" onClick={openAdd} data-testid="customer-add">
          {t("addCustomer")}
        </Button>
      </div>

      {customers.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-muted-foreground">{t("noCustomers")}</p>
          <Button onClick={openAdd} data-testid="customer-add-empty">
            {t("addFirst")}
          </Button>
        </div>
      ) : (
        <ul className="mt-4 divide-y rounded-lg border">
          {customers.map((c) => (
            <li
              key={c.id}
              className="flex min-h-12 items-center justify-between px-4 py-2"
              data-testid="customer-row"
            >
              <Link
                href={`/customers/${c.id}`}
                className="flex flex-1 items-center gap-4 hover:underline"
                data-testid="customer-row-link"
              >
                <span className="font-medium" data-testid="customer-name">
                  {c.name}
                </span>
                <span className="text-sm text-muted-foreground" data-testid="customer-phone">
                  {c.phone ?? "—"}
                </span>
              </Link>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEdit(c)}
                  data-testid="customer-edit"
                >
                  {tCommon("edit")}
                </Button>
                <DeleteCustomerButton id={c.id} name={c.name} deleteAction={deleteAction} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <CustomerDialog
        key={editing?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={handleOpenChange}
        customer={editing}
        createAction={createAction}
        updateAction={updateAction}
      />
    </>
  );
}
