# Searchable booking pickers — Plan

Spec: `docs/superpowers/specs/2026-12-13-searchable-selects-design.md`.

1. [x] `src/components/ui/combobox.tsx` — styled Base UI Combobox parts.
2. [x] `src/components/SearchableSelect.tsx` — `{ id, name }` picker with hidden form input.
3. [x] `BookingDialog` — Customer and each procedure row use `SearchableSelect`; Status stays native.
4. [x] i18n — `calendar.noMatches` in `en.json` / `uk.json`; reuse `chooseCustomer` /
   `chooseProcedure` as placeholders.
5. [x] `e2e/calendar.spec.ts` — `pick()` helper replaces `selectOption` for comboboxes; assert
   filtering hides non-matches, shows "No matches", and edit mode pre-fills the customer.
6. [x] Verify: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`, `pnpm build`.
