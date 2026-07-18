"use client";

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
  "data-testid"?: string;
  name?: string;
  id?: string;
  required?: boolean;
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder,
  className,
  "aria-label": ariaLabel,
  "data-testid": dataTestId,
  name,
  id,
  required,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [inputValue, setInputValue] = React.useState("");

  const filteredOptions = React.useMemo(() => {
    const query = inputValue.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option) =>
      option.label.toLowerCase().includes(query)
    );
  }, [options, inputValue]);

  const itemToStringLabel = React.useCallback(
    (val: string) => {
      const option = options.find((opt) => opt.value === val);
      return option ? option.label : "";
    },
    [options]
  );

  // Progressive enhancement: render native select if options list is small (<= 5)
  if (options.length <= 5) {
    return (
      <select
        id={id}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={dataTestId}
        aria-label={ariaLabel}
        name={name}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <ComboboxPrimitive.Root
      value={value}
      onValueChange={(val) => {
        if (typeof val === "string") {
          onChange(val);
        } else if (val === null) {
          onChange("");
        }
      }}
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setInputValue("");
        }
      }}
      itemToStringLabel={itemToStringLabel}
      autoHighlight
    >
      {name && <input type="hidden" name={name} value={value} required={required} />}
      <div className={cn("relative w-full", className)}>
        <ComboboxPrimitive.InputGroup className="relative flex w-full items-center">
          <ComboboxPrimitive.Input
            id={id}
            required={required}
            placeholder={placeholder}
            aria-label={ariaLabel}
            data-testid={dataTestId}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 pr-8 text-sm shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            onChange={(e) => setInputValue(e.target.value)}
          />
          <ComboboxPrimitive.Trigger
            aria-label="Toggle options"
            className="absolute right-0 top-0 flex h-full w-9 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <ChevronsUpDownIcon className="size-4" />
          </ComboboxPrimitive.Trigger>
        </ComboboxPrimitive.InputGroup>

        <ComboboxPrimitive.Portal>
          <ComboboxPrimitive.Positioner
            side="bottom"
            sideOffset={4}
            align="start"
            className="isolate z-50 w-(--anchor-width) min-w-[200px]"
          >
            <ComboboxPrimitive.Popup className="z-50 max-h-[300px] w-full overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
              <ComboboxPrimitive.List>
                {filteredOptions.length === 0 ? (
                  <div className="py-2 px-3 text-sm text-muted-foreground select-none">
                    No results found
                  </div>
                ) : (
                  filteredOptions.map((opt) => (
                    <ComboboxPrimitive.Item
                      key={opt.value}
                      value={opt.value}
                      className="group relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                    >
                      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                        <ComboboxPrimitive.ItemIndicator>
                          <CheckIcon className="size-4" />
                        </ComboboxPrimitive.ItemIndicator>
                      </span>
                      {opt.label}
                    </ComboboxPrimitive.Item>
                  ))
                )}
              </ComboboxPrimitive.List>
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      </div>
    </ComboboxPrimitive.Root>
  );
}
