"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { buildContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { createProcedure, deleteProcedure, updateProcedure } from "@/lib/procedures";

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

export async function createProcedureAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const name = String(formData.get("name") ?? "");
    const priceStr = String(formData.get("price") ?? "").trim();
    const price = priceStr === "" ? null : Number(priceStr);
    await createProcedure(await getCtx(), { name, price });
    revalidatePath("/procedures");
    return { ok: true };
  } catch (e) {
    return toResult(e);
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
    await updateProcedure(await getCtx(), id, { name, price });
    revalidatePath("/procedures");
    return { ok: true };
  } catch (e) {
    return toResult(e);
  }
}

export async function deleteProcedureAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteProcedure(await getCtx(), id);
  revalidatePath("/procedures");
}
