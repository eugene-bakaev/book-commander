export const SUPPORTED_LOCALES = ["en", "uk"] as const;
export const DEFAULT_LOCALE = "en" as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
