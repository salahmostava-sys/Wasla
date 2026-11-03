import * as React from "react";
import {
  Button as AriaButton,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  Popover as AriaPopover,
  Select as AriaSelect,
  SelectValue as AriaSelectValue,
} from "react-aria-components";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@shared/lib/utils";
import { TRIGGER_NATIVE_CHROME } from "@shared/components/ui/field-chrome";

/**
 * React Aria Components' Select under the `Select / SelectTrigger / SelectValue /
 * SelectContent / SelectItem` API — 29 call sites, 158 selects between them.
 *
 * React Aria's Select is a tree of a trigger `Button`, a `Popover` and a `ListBox`
 * of `ListBoxItem`s. The previous API described the same thing as a trigger holding
 * a value placeholder, beside a content box holding items keyed by `value`, so
 * `SelectTrigger`, `SelectValue`, `SelectContent` and `SelectItem` are markers here:
 * they carry props and children, render nothing themselves, and `Select` reads the
 * tree and assembles one React Aria Select from it. `SelectItem`'s `value` becomes
 * the item `id`.
 *
 * Items are collected recursively, because call sites build them with `.map()`, `&&`
 * guards and fragments; a flat `Children.forEach` would miss anything nested.
 *
 * ── Styling ──────────────────────────────────────────────────────────────────
 * The Select root is `display: contents`, so the trigger is the element taking part
 * in the caller's layout — the `w-20`, `w-[92px]`, `flex-1` and `mx-auto` that call
 * sites pass on `SelectTrigger` land on it. `min-h-0` matters because a third of
 * these selects are `h-7` or `h-8`.
 */

/**
 * The marker prop types are written out rather than extended from DOM props:
 * listing what the call sites actually pass keeps the boundary honest and the
 * errors readable.
 */
export interface SelectItemProps {
  value: string;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
  /** Plain-text form of `children`, for typeahead. Derived from the children when omitted. */
  textValue?: string;
  /**
   * Runs when this option is chosen.
   *
   * Selection is reported once, by the Select, as a key — so `Select` looks the chosen
   * item up and calls this. One call site needs it: picking a nationality saves it
   * immediately.
   */
  onSelect?: () => void;
}

/** Marker: `Select` rebuilds these as React Aria list box items. */
const SelectItem = (_props: SelectItemProps) => null;
SelectItem.displayName = "SelectItem";

export interface SelectValueProps {
  placeholder?: string;
}

/** Marker: `Select` reads the placeholder off this. */
const SelectValue = (_props: SelectValueProps) => null;
SelectValue.displayName = "SelectValue";

export interface SelectTriggerProps {
  id?: string;
  className?: string;
  dir?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  children?: React.ReactNode;
}

/** Marker: `Select` reads the trigger's id, class list and label off this. */
const SelectTrigger = (_props: SelectTriggerProps) => null;
SelectTrigger.displayName = "SelectTrigger";

export interface SelectContentProps {
  className?: string;
  /** Forwarded to the popover, which is portalled out of the app's `dir` tree. */
  dir?: string;
  children?: React.ReactNode;
}

/** Marker: `Select` reads the option list out of this. */
const SelectContent = (_props: SelectContentProps) => null;
SelectContent.displayName = "SelectContent";

/**
 * Flattens whatever a caller built — arrays from `.map()`, fragments, `&&` guards — down
 * to the `SelectItem` markers inside it.
 */
const collectItems = (node: React.ReactNode, into: SelectItemProps[] = []): SelectItemProps[] => {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === SelectItem) {
      into.push(child.props as SelectItemProps);
      return;
    }
    if (child.type === React.Fragment) {
      collectItems((child.props as React.PropsWithChildren).children, into);
    }
  });

  return into;
};

/**
 * The plain text inside a node, for typeahead — options are often coloured chips
 * rather than bare strings.
 */
const textFromNode = (node: React.ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textFromNode).join("");
  if (React.isValidElement<React.PropsWithChildren>(node)) return textFromNode(node.props.children);
  return "";
};

export interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  /** Controls whether the listbox is open. One call site pins a select open. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}

const Select = ({ value, defaultValue, onValueChange, disabled, open, onOpenChange, children }: SelectProps) => {
  let trigger: SelectTriggerProps | undefined;
  let content: SelectContentProps | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === SelectTrigger) trigger = child.props as SelectTriggerProps;
    if (child.type === SelectContent) content = child.props as SelectContentProps;
  });

  let placeholder: string | undefined;
  React.Children.forEach(trigger?.children, (child) => {
    if (React.isValidElement(child) && child.type === SelectValue) {
      placeholder = (child.props as SelectValueProps).placeholder;
    }
  });

  const { className: triggerClassName, children: _triggerChildren, id: triggerId, dir: triggerDir, ...triggerRest } = trigger ?? {};
  const items = collectItems(content?.children);
  // The trigger is a button: an external <label htmlFor> does not reach its accessible
  // name. A trigger with an id is named by the label whose id is `${id}-label` (set by
  // the shared Label).
  const labelledBy = triggerRest["aria-labelledby"]
    ?? (!triggerRest["aria-label"] && triggerId ? `${triggerId}-label` : undefined);
  // Last resort for a trigger nobody named (no id, no aria-label): describe it by its
  // placeholder or its current option, so it is never announced as an anonymous button.
  const selectedItem = items.find((item) => item.value === (value ?? defaultValue));
  const fallbackLabel = triggerRest["aria-label"] || labelledBy
    ? undefined
    : (typeof placeholder === "string" && placeholder.trim())
      || (selectedItem ? (selectedItem.textValue ?? textFromNode(selectedItem.children)) : undefined)
      || undefined;

  return (
    <AriaSelect
      className="contents"
      // A select with nothing chosen reports no key at all — `""` would be a real
      // selection and the placeholder would stop showing, which is how most of these
      // selects render their "all" state.
      selectedKey={value === undefined ? undefined : value === "" ? null : value}
      defaultSelectedKey={defaultValue === undefined || defaultValue === "" ? undefined : defaultValue}
      onSelectionChange={(key) => {
        if (key === null || key === undefined) return;
        onValueChange?.(String(key));
        items.find((item) => item.value === String(key))?.onSelect?.();
      }}
      isDisabled={disabled}
      isOpen={open}
      onOpenChange={onOpenChange}
      placeholder={placeholder}
      aria-label={triggerRest["aria-label"] ?? fallbackLabel}
      aria-labelledby={labelledBy}
      aria-describedby={triggerRest["aria-describedby"]}
    >
      <AriaButton
        id={triggerId}
        dir={triggerDir}
        data-ds-control="select"
        className={cn(TRIGGER_NATIVE_CHROME, triggerClassName)}
      >
        <AriaSelectValue className="flex min-w-0 flex-1 flex-row items-center gap-1.5 whitespace-nowrap text-start font-medium data-[placeholder]:font-normal data-[placeholder]:text-[hsl(var(--placeholder-foreground))]" />
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </AriaButton>
      <AriaPopover
        // The popover is portalled to the document body, outside the tree that carries
        // the app's `dir`, so the selects that render Arabic option lists pass it.
        dir={content?.dir}
        offset={4}
        // ui-audit-ignore-next-line focus-outline-removed -- popover wrapper only positions the list; React Aria moves focus into the listbox options
        className="z-[70] min-w-[var(--trigger-width)] outline-none"
      >
        <AriaListBox
          className={cn(
            // ui-audit-ignore-next-line focus-outline-removed -- listbox container hands focus to its options; the focused option draws the ring
            "max-h-72 min-w-[8rem] overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-float outline-none",
            content?.className,
          )}
        >
          {items.map((item) => (
            <AriaListBoxItem
              key={item.value}
              id={item.value}
              textValue={item.textValue ?? textFromNode(item.children)}
              isDisabled={item.disabled}
              className={cn(
                "flex cursor-pointer flex-row items-center justify-start gap-2 rounded-sm px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[focus-visible]:ring-2 data-[focus-visible]:ring-inset data-[focus-visible]:ring-ring",
                "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
                "disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11",
                item.className,
              )}
            >
              {({ isSelected }) => (
                <>
                  <span className="flex min-w-0 flex-1 flex-row items-center justify-start gap-2">{item.children}</span>
                  {isSelected && <Check aria-hidden className="size-4 shrink-0 ms-auto" />}
                </>
              )}
            </AriaListBoxItem>
          ))}
        </AriaListBox>
      </AriaPopover>
    </AriaSelect>
  );
};

export { Select, SelectValue, SelectTrigger, SelectContent, SelectItem };
