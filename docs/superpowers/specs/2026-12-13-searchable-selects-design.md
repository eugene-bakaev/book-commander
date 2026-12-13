# Searchable booking pickers — Design

**Status:** implemented (2026-12-13)
**Scope:** type-to-filter Customer and Procedure pickers in the booking dialog.
**Companion:** `docs/superpowers/plans/2026-12-13-searchable-selects.md`.

## Why

The booking dialog used native `<select>`s for Customer and Procedures. Both lists grow without
bound, and scrolling a native list is slow on a phone. The master should be able to type a few
letters and pick from the filtered list.

## Inventory

Every value picker in `src/` lives in `src/components/BookingDialog.tsx`:

| Field | Searchable? |
|---|---|
| Customer (`customerId`) | Yes — grows with the client base |
| Procedure rows (`procedureIds`, repeated) | Yes — grows with the catalog |
| Status (`status`) | No — 4 fixed enum values; filtering adds friction |

`DropdownMenu` usages (nav, locale switcher) are action menus, not value pickers.

## Design

- Base UI `Combobox` (`@base-ui/react/combobox`, already a dependency). No new packages.
- `src/components/ui/combobox.tsx` — shadcn-style styled parts (input + chevron trigger, popup,
  list, item with check indicator, empty state), matching `input.tsx` / `dropdown-menu.tsx`.
- `src/components/SearchableSelect.tsx` — typed `{ id, name }` picker used by both fields.
  `name` renders a hidden input whose value is the option id, so `FormData`, server actions
  and validation are unchanged. Options are compared by id because `router.refresh()` (after
  inline "+ New") re-creates the option objects.
- Built-in filter: case- and diacritic-insensitive substring match; `autoHighlight` so Enter
  picks the top match. Empty results show `calendar.noMatches`.
- Customer becomes controlled state in `BookingDialog` (the dialog is remounted per open via
  its `key`, and `handleOpenChange` resets it alongside procedure rows).

## Out of scope

- Auto-selecting a customer/procedure just created via inline "+ New".
- "Create '<query>'" from the empty state.
