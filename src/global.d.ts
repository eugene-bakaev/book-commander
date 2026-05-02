import type en from "./messages/en.json";

declare global {
  // Makes t("nav.dashboard") typecheck against the actual JSON.
  type IntlMessages = typeof en;
}
