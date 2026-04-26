"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { buildContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { createCustomer, deleteCustomer, updateCustomer } from "@/lib/customers";

async function getCtx() {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}

export type ActionResult = { ok: true } | { ok: false; error: string };

function toResult(err: unknown): ActionResult {
  if (err instanceof ValidationError || err instanceof NotFoundError) {
    return { ok: false, error: err.message };
  }
  throw err;
}

export async function createCustomerAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const name = String(formData.get("name") ?? "");
    const phone = String(formData.get("phone") ?? "");
    const notes = String(formData.get("notes") ?? "");
    await createCustomer(await getCtx(), { name, phone, notes });
    revalidatePath("/customers");
    return { ok: true };
  } catch (e) {
    return toResult(e);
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
    await updateCustomer(await getCtx(), id, { name, phone, notes });
    revalidatePath("/customers");
    return { ok: true };
  } catch (e) {
    return toResult(e);
  }
}

export async function deleteCustomerAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteCustomer(await getCtx(), id);
  revalidatePath("/customers");
}
