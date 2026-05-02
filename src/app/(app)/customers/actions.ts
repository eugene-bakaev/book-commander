"use server";

import { revalidatePath } from "next/cache";
import { getActionContext, mapKnownErrorToResult } from "@/lib/server-actions";
import type { ActionErrorResult } from "@/lib/server-actions";
import { createCustomer, deleteCustomer, updateCustomer } from "@/lib/customers";

export type ActionResult = { ok: true } | ActionErrorResult;

export async function createCustomerAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const name = String(formData.get("name") ?? "");
    const phone = String(formData.get("phone") ?? "");
    const notes = String(formData.get("notes") ?? "");
    await createCustomer(await getActionContext(), { name, phone, notes });
    revalidatePath("/customers");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function updateCustomerAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "");
    const phone = String(formData.get("phone") ?? "");
    const notes = String(formData.get("notes") ?? "");
    await updateCustomer(await getActionContext(), id, { name, phone, notes });
    revalidatePath("/customers");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function deleteCustomerAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteCustomer(await getActionContext(), id);
  revalidatePath("/customers");
}

export async function deleteCustomerWithResultAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = String(formData.get("id") ?? "");
    await deleteCustomer(await getActionContext(), id);
    revalidatePath("/customers");
    revalidatePath(`/customers/${id}`);
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}
