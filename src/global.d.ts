import type en from "./messages/en.json";

declare global {
  type IntlMessages = typeof en;
}
