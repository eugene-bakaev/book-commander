"use client";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

export type SearchableOption = { id: string; name: string };

type Props = {
  name: string;
  options: SearchableOption[];
  value: string;
  onValueChange: (id: string) => void;
  placeholder: string;
  emptyText: string;
  id?: string;
  "aria-label"?: string;
  "data-testid"?: string;
};

export function SearchableSelect({
  name,
  options,
  value,
  onValueChange,
  placeholder,
  emptyText,
  id,
  "aria-label": ariaLabel,
  "data-testid": testId,
}: Props) {
  const selected = options.find((o) => o.id === value) ?? null;

  return (
    <Combobox<SearchableOption>
      name={name}
      items={options}
      value={selected}
      onValueChange={(next) => onValueChange(next?.id ?? "")}
      itemToStringLabel={(o) => o.name}
      itemToStringValue={(o) => o.id}
      // Options are re-created after router.refresh(), so compare by id, not identity.
      isItemEqualToValue={(a, b) => a.id === b.id}
      autoHighlight
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        aria-label={ariaLabel}
        data-testid={testId}
      />
      <ComboboxContent>
        <ComboboxEmpty>{emptyText}</ComboboxEmpty>
        <ComboboxList>
          {(option: SearchableOption) => (
            <ComboboxItem key={option.id} value={option}>
              {option.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
