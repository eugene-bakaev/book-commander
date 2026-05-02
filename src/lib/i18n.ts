import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

export const SUPPORTED_LOCALES = ["en", "uk"] as const;
export const DEFAULT_LOCALE = "en" as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export async function setLocaleAction(locale: Locale): Promise<void> {
  "use server";
  if (!(SUPPORTED_LOCALES as readonly string[]).includes(locale)) return;
  (await cookies()).set("locale", locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}
