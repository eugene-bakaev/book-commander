"use server";

import { revalidatePath } from "next/cache";
import { getActionContext, mapKnownErrorToResult } from "@/lib/server-actions";
import type { ActionErrorResult } from "@/lib/server-actions";
import { createProcedure, deleteProcedure, updateProcedure } from "@/lib/procedures";

export type ActionResult = { ok: true } | ActionErrorResult;

export async function createProcedureAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const name = String(formData.get("name") ?? "");
    const priceStr = String(formData.get("price") ?? "").trim();
    const price = priceStr === "" ? null : Number(priceStr);
    await createProcedure(await getActionContext(), { name, price });
    revalidatePath("/procedures");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function updateProcedureAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "");
    const priceStr = String(formData.get("price") ?? "").trim();
    const price = priceStr === "" ? null : Number(priceStr);
    await updateProcedure(await getActionContext(), id, { name, price });
    revalidatePath("/procedures");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}

export async function deleteProcedureAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteProcedure(await getActionContext(), id);
  revalidatePath("/procedures");
}
