import * as React from "react";
import { Select as HeroSelect, SelectItem as HeroSelectItem } from "@heroui/react";

import { cn } from "@shared/lib/utils";
import { TRIGGER_CHROME } from "@shared/components/ui/field-chrome";

/**
 * HeroUI's Select under the `Select / SelectTrigger / SelectValue / SelectContent /
 * SelectItem` API — 29 call sites, 158 selects between them.
 *
 * ── Why this one is an assembler rather than a pass-through ───────────────────
 * HeroUI's Select is a react-stately *collection*: it takes its options as its own
 * direct `SelectItem` children, keyed by `key`, and renders the trigger, the popover
 * and the listbox itself. The previous API described the same thing as a tree — a
 * trigger holding a value placeholder, beside a content box holding items keyed by
 * `value`.
 *
 * The two cannot be composed, because a collection will not look through a wrapper to
 * find its items. So `SelectTrigger`, `SelectValue`, `SelectContent` and `SelectItem`
 * are markers here: they carry props and children, render nothing themselves, and
 * `Select` reads the tree and rebuilds it as one HeroUI Select. `SelectItem`'s `value`
 * becomes the collection `key`, which `Select` has to assign — `key` can only be set by
 * whoever creates the element, never from inside the component itself.
 *
 * Items are collected recursively, because call sites build them with `.map()`, `&&`
 * guards and fragments; a flat `Children.forEach` would miss anything nested.
 *
 * ── Styling ──────────────────────────────────────────────────────────────────
 * `SelectTrigger`'s `className` reaches HeroUI's `trigger` slot, which is the element it
 * used to be. As in `input.tsx`, the two boxes HeroUI wraps around that trigger are set
 * to `display: contents`, so the trigger is still the element taking part in the
 * caller's layout — otherwise the `w-20`, `w-[92px]`, `flex-1` and `mx-auto` that call
 * sites pass would land on a box that no longer drives anything.
 *
 * `min-h-0` matters for the same reason it does on the input: HeroUI floors its trigger
 * at `min-h-10`, and a third of these selects are `h-7` or `h-8`.
 */

/**
 * The marker prop types are written out rather than extended from DOM props, and that
 * is deliberate. These props are forwarded onto HeroUI's Select, which is typed against
 * `HTMLSelectElement`; inheriting `<button>` or `<div>` attributes drags in ~280 handler
 * types keyed to the wrong element and every one of them collides. Listing what the call
 * sites actually pass keeps the boundary honest and the errors readable.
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
   * A collection item cannot carry its own handler — selection is reported once, by the
   * Select, as a set of keys. So `Select` looks the chosen item up and calls this. One
   * call site needs it: picking a nationality saves it immediately.
   */
  onSelect?: () => void;
}

/** Marker: `Select` rebuilds these as HeroUI collection items. */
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
 * The plain text inside a node. HeroUI uses it for typeahead and warns when an item's
 * children are not a bare string — which they often are not here, since several selects
 * render their options as coloured chips.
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

  const { className: triggerClassName, children: _triggerChildren, ...triggerRest } = trigger ?? {};
  const items = collectItems(content?.children);
  // HeroUI's trigger is a button: an external <label htmlFor> does not reach its
  // accessible name, and HeroUI warns once per render. A trigger with an id is
  // named by the label whose id is `${id}-label` (set by the shared Label).
  const labelledBy = triggerRest["aria-labelledby"]
    ?? (!triggerRest["aria-label"] && triggerRest.id ? `${triggerRest.id}-label` : undefined);
  // Last resort for a trigger nobody named (no id, no aria-label): describe it by its
  // placeholder or its current option. Without any name HeroUI logs an accessibility
  // warning on every render — dozens per page on the salary table.
  const selectedItem = items.find((item) => item.value === (value ?? defaultValue));
  const fallbackLabel = triggerRest["aria-label"] || labelledBy
    ? undefined
    : (typeof placeholder === "string" && placeholder.trim())
      || (selectedItem ? (selectedItem.textValue ?? textFromNode(selectedItem.children)) : undefined)
      || undefined;

  return (
    <HeroSelect
      // A select with nothing chosen has to report no keys at all. Passing `[""]` makes
      // react-stately treat the empty string as a real selection, and the placeholder
      // stops showing — which is how most of these selects render their "all" state.
      selectedKeys={value === undefined || value === "" ? [] : [value]}
      defaultSelectedKeys={defaultValue === undefined ? undefined : [defaultValue]}
      onSelectionChange={(keys) => {
        const [key] = Array.from(keys as Set<React.Key>);
        if (key === undefined) return;
        onValueChange?.(String(key));
        items.find((item) => item.value === String(key))?.onSelect?.();
      }}
      isDisabled={disabled}
      isOpen={open}
      onOpenChange={onOpenChange}
      placeholder={placeholder}
      // The popover is portalled to the document body, outside the tree that carries the
      // app's `dir`, so the two selects that render Arabic option lists pass it explicitly.
      popoverProps={content?.dir === undefined ? undefined : { dir: content.dir }}
      // No floating label — the trigger showed the selected option and nothing else — and
      // no clearing the selection by re-picking it, which HeroUI allows by default.
      disallowEmptySelection
      variant="bordered"
      radius="md"
      classNames={{
        base: "contents",
        mainWrapper: "contents",
        trigger: cn(TRIGGER_CHROME, triggerClassName),
        value: "text-start font-medium flex flex-row items-center gap-1.5 whitespace-nowrap",
        innerWrapper: "flex flex-row items-center gap-1.5 w-full",
        popoverContent: cn("min-w-[8rem] rounded-md border bg-popover p-1 text-popover-foreground", content?.className),
      }}
      {...triggerRest}
      aria-label={triggerRest["aria-label"] ?? fallbackLabel}
      aria-labelledby={labelledBy}
    >
      {items.map((item) => (
        <HeroSelectItem
          key={item.value}
          textValue={item.textValue ?? textFromNode(item.children)}
          isDisabled={item.disabled}
          className={cn("flex flex-row items-center gap-2 text-start justify-start", item.className)}
          classNames={{
            base: "flex flex-row items-center gap-2 text-start justify-start cursor-pointer",
            wrapper: "flex flex-row items-center gap-2 text-start justify-start w-full",
            title: "flex flex-row items-center gap-2 text-start justify-start w-full",
            selectedIcon: "shrink-0 ms-auto",
          }}
        >
          {item.children}
        </HeroSelectItem>
      ))}
    </HeroSelect>
  );
};

export { Select, SelectValue, SelectTrigger, SelectContent, SelectItem };
