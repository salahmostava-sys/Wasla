import * as React from "react";
import {
  ComboBox as AriaComboBox,
  Input as AriaInput,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  Popover as AriaPopover,
} from "react-aria-components";

import { cn } from "@shared/lib/utils";
import { INPUT_CHROME } from "@shared/components/ui/field-chrome";

/**
 * React Aria Components' ComboBox — a search field that filters a list as you type.
 *
 * This replaces the `command.tsx` that wrapped cmdk. That file existed to build a
 * filtered picker out of parts (an input, a list, an empty state, groups, items) and
 * had to be composed inside a Popover with a separate trigger button to be useful. One
 * call site used it: the employee picker in the advances dialog.
 *
 * React Aria ships the whole thing as one component — input, popover, listbox,
 * filtering, keyboard navigation and the empty state — so keeping the parts-based API
 * would have meant reimplementing its filtering by hand. `items` is taken as data
 * rather than as children, so each option's `id` is assigned here, the same way
 * `select.tsx` rebuilds its items.
 *
 * The input carries the same field chrome as `input.tsx` directly (there is no
 * wrapper), and opens its list on focus: the picker has no separate trigger button.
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
  ({ items, onSelect, placeholder, emptyContent, className, autoFocus, "aria-label": ariaLabel }, ref) => (
    <AriaComboBox
      aria-label={ariaLabel}
      autoFocus={autoFocus} // skipcq: JS-0757
      allowsEmptyCollection
      menuTrigger="focus"
      className="w-full"
      onSelectionChange={(key) => {
        if (key !== null && key !== undefined) onSelect(String(key));
      }}
    >
      <AriaInput ref={ref} placeholder={placeholder} className={cn(INPUT_CHROME, className)} />
      <AriaPopover
        offset={4}
        // ui-audit-ignore-next-line focus-outline-removed -- popover wrapper is never focused: ComboBox keeps DOM focus on the input and points at the option via aria-activedescendant
        className="z-[70] min-w-[var(--trigger-width)] outline-none"
      >
        <AriaListBox
          renderEmptyState={() => <div className="p-2 text-sm text-muted-foreground">{emptyContent}</div>}
          // ui-audit-ignore-next-line focus-outline-removed -- listbox container is never focused: virtual focus, DOM focus stays on the input; the focused option draws the ring
          className="max-h-72 overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-float outline-none"
        >
          {items.map((item) => (
            <AriaListBoxItem
              key={item.value}
              id={item.value}
              textValue={item.textValue ?? (typeof item.label === "string" ? item.label : item.value)}
              isDisabled={item.disabled}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm outline-none hover:bg-accent focus:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[focus-visible]:ring-2 data-[focus-visible]:ring-inset data-[focus-visible]:ring-ring data-[disabled]:opacity-50 pointer-coarse:min-h-11"
            >
              {item.label ?? item.value}
            </AriaListBoxItem>
          ))}
        </AriaListBox>
      </AriaPopover>
    </AriaComboBox>
  ),
);
Autocomplete.displayName = "Autocomplete";

export { Autocomplete };
