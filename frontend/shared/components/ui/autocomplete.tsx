import * as React from "react";
import { Autocomplete as HeroAutocomplete, AutocompleteItem as HeroAutocompleteItem } from "@heroui/react";

import { cn } from "@shared/lib/utils";
import { FIELD_CHROME, NESTED_FIELD_CONTROL } from "@shared/components/ui/field-chrome";

/**
 * HeroUI's Autocomplete — a search field that filters a list as you type.
 *
 * This replaces the `command.tsx` that wrapped cmdk. That file existed to build a
 * filtered picker out of parts (an input, a list, an empty state, groups, items) and
 * had to be composed inside a Popover with a separate trigger button to be useful. One
 * call site used it: the employee picker in the advances dialog.
 *
 * HeroUI ships the whole thing as one component — input, popover, listbox, filtering,
 * keyboard navigation and the empty state — so keeping the parts-based API would have
 * meant reimplementing HeroUI's filtering by hand next to the version HeroUI already
 * has. That is the duplication this migration is meant to remove, so the call site now
 * uses this instead and `command.tsx` is gone.
 *
 * `items` is taken as data rather than as children. HeroUI's collection needs each
 * item's `key`, which only the element's creator can set, and passing data lets this
 * adapter do that — the same reason `select.tsx` rebuilds its items.
 */

export interface AutocompleteOption {
  /** The collection key, and what `onSelect` reports. */
  value: string;
  /** What the option shows. Falls back to `value`. */
  label?: React.ReactNode;
  /** What typing matches against, when the label is not plain text. */
  textValue?: string;
  disabled?: boolean;
}

export interface AutocompleteProps {
  items: readonly AutocompleteOption[];
  onSelect: (value: string) => void;
  placeholder?: string;
  /** Required: the field has no visible label of its own. */
  "aria-label": string;
  /** Shown when nothing matches what was typed. */
  emptyContent?: string;
  className?: string;
  autoFocus?: boolean;
}

const Autocomplete = React.forwardRef<HTMLInputElement, AutocompleteProps>(
  ({ items, onSelect, placeholder, emptyContent, className, ...props }, ref) => (
    <HeroAutocomplete
      ref={ref}
      variant="bordered"
      radius="md"
      placeholder={placeholder}
      // The list is rebuilt from `items` on every keystroke, so there is nothing to gain
      // from HeroUI holding a selection — the caller acts on the pick and closes.
      allowsEmptyCollection
      listboxProps={{ emptyContent }}
      inputProps={{
        classNames: {
          inputWrapper: cn(FIELD_CHROME, className),
          input: NESTED_FIELD_CONTROL,
        },
      }}
      popoverProps={{ classNames: { content: "rounded-md border bg-popover p-1 text-popover-foreground" } }}
      onSelectionChange={(key) => {
        if (key !== null && key !== undefined) onSelect(String(key));
      }}
      {...props}
    >
      {items.map((item) => (
        <HeroAutocompleteItem key={item.value} textValue={item.textValue} isDisabled={item.disabled}>
          {item.label ?? item.value}
        </HeroAutocompleteItem>
      ))}
    </HeroAutocomplete>
  ),
);
Autocomplete.displayName = "Autocomplete";

export { Autocomplete };
