import * as React from "react";
import {
  Header as AriaHeader,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuSection as AriaMenuSection,
  MenuTrigger as AriaMenuTrigger,
  Popover as AriaPopover,
  Pressable,
  Separator as AriaSeparator,
} from "react-aria-components";
import { Check } from "lucide-react";

import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET_HEIGHT } from "@shared/components/ui/touch-target";

/**
 * React Aria Components' Menu under the `DropdownMenu / DropdownMenuTrigger /
 * DropdownMenuContent / DropdownMenuItem` API — 14 call sites.
 *
 * ── Why this is an assembler ──────────────────────────────────────────────────
 * React Aria's menu is a collection: `MenuItem` children keyed by `id`, which it
 * will not find through a wrapper. The previous API described a flat list where a
 * `DropdownMenuLabel` was a heading, a `DropdownMenuSeparator` was a rule, and both
 * were siblings of the items rather than containers. So `DropdownMenu` reads the flat
 * list and groups it — a label opens a new titled `MenuSection`, a separator closes
 * the current section with a rule after it. When a menu has neither (10 of the 14 do
 * not), the items are emitted directly with no section wrapper.
 *
 * ── Checkbox items ───────────────────────────────────────────────────────────
 * A collection item cannot own its checked state; selection belongs to the menu. So a
 * menu containing `DropdownMenuCheckboxItem`s switches to `selectionMode="multiple"`,
 * reports its checked keys through `selectedKeys`, and translates React Aria's single
 * `onSelectionChange` back into the per-item `onCheckedChange` calls the call site
 * expects. Multi-select menus stay open on each pick — the columns menu is meant to
 * stay open while several columns are toggled.
 *
 * ── Trigger ──────────────────────────────────────────────────────────────────
 * The app's `Button` is a plain `<button>`, which React Aria cannot hand press
 * handlers to on its own, so the trigger is wrapped in `Pressable`.
 *
 * ── Navigation items ─────────────────────────────────────────────────────────
 * `href` routes client-side rather than reloading the page, because
 * `ReactAriaRootProvider` is wired to react-router's `navigate` and `useHref` — that
 * wiring exists for exactly this.
 */

type Align = "start" | "center" | "end";

/** Radix's default menu position, and so this adapter's. */
const DEFAULT_ALIGN: Align = "start";

export interface DropdownMenuItemProps {
  /** Called once when the menu reports the action for this item. */
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** Navigates client-side, replacing the previous `asChild` + router `<Link>`. */
  href?: string;
  children?: React.ReactNode;
  /** Accessible label for items whose visual content is not plain text. */
  textValue?: string;
}

/** Marker: `DropdownMenu` rebuilds these as React Aria menu items. */
const DropdownMenuItem = (_props: DropdownMenuItemProps) => null;
DropdownMenuItem.displayName = "DropdownMenuItem";

export interface DropdownMenuCheckboxItemProps {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
  /** Accessible label for items whose visual content is not plain text. */
  textValue?: string;
}

/** Marker: turns its menu into a multi-selection menu. */
const DropdownMenuCheckboxItem = (_props: DropdownMenuCheckboxItemProps) => null;
DropdownMenuCheckboxItem.displayName = "DropdownMenuCheckboxItem";

/** Marker: becomes the title of the section that follows it. */
const DropdownMenuLabel = (_props: { className?: string; children?: React.ReactNode }) => null;
DropdownMenuLabel.displayName = "DropdownMenuLabel";

/** Marker: becomes a divider after the section it closes. */
const DropdownMenuSeparator = (_props: { className?: string }) => null;
DropdownMenuSeparator.displayName = "DropdownMenuSeparator";

export interface DropdownMenuTriggerProps {
  /** Accepted and ignored — the trigger element is always used directly. */
  asChild?: boolean;
  children: React.ReactElement;
}

/** Marker: `DropdownMenu` renders this child as the trigger. */
const DropdownMenuTrigger = (_props: DropdownMenuTriggerProps) => null;
DropdownMenuTrigger.displayName = "DropdownMenuTrigger";

export interface DropdownMenuContentProps {
  className?: string;
  /** Extra classes for the menu element itself when items need their own scroll region. */
  menuClassName?: string;
  align?: Align;
  sideOffset?: number;
  children?: React.ReactNode;
}

/** Marker: `DropdownMenu` reads the menu's entries and panel props out of this. */
const DropdownMenuContent = (_props: DropdownMenuContentProps) => null;
DropdownMenuContent.displayName = "DropdownMenuContent";

/** One entry of the flat list a caller wrote inside `DropdownMenuContent`. */
type Entry =
  | { kind: "item"; key: string; props: DropdownMenuItemProps }
  | { kind: "checkbox"; key: string; props: DropdownMenuCheckboxItemProps }
  | { kind: "label"; title: React.ReactNode }
  | { kind: "separator" };

/** A run of entries between a label and/or a separator. */
type Group = { title?: React.ReactNode; showDivider: boolean; entries: Entry[] };

/**
 * Flattens the caller's children — `.map()` results, fragments and `&&` guards — into
 * entries. Keys are positional: menu items have no stable identity of their own, and the
 * order is fixed by the markup.
 */
const collectEntries = (node: React.ReactNode, into: Entry[] = []): Entry[] => {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return;

    if (child.type === React.Fragment) {
      collectEntries((child.props as React.PropsWithChildren).children, into);
      return;
    }
    if (child.type === DropdownMenuItem) {
      into.push({ kind: "item", key: `item-${into.length}`, props: child.props as DropdownMenuItemProps });
      return;
    }
    if (child.type === DropdownMenuCheckboxItem) {
      into.push({
        kind: "checkbox",
        key: `check-${into.length}`,
        props: child.props as DropdownMenuCheckboxItemProps,
      });
      return;
    }
    if (child.type === DropdownMenuLabel) {
      into.push({ kind: "label", title: (child.props as React.PropsWithChildren).children });
      return;
    }
    if (child.type === DropdownMenuSeparator) {
      into.push({ kind: "separator" });
    }
  });

  return into;
};

/** Splits entries into sections at each label (a new title) and separator (a divider). */
const groupEntries = (entries: Entry[]): Group[] => {
  const groups: Group[] = [];
  let current: Group = { showDivider: false, entries: [] };

  const flush = (showDivider: boolean) => {
    if (current.entries.length > 0 || current.title !== undefined) {
      groups.push({ ...current, showDivider });
    }
    current = { showDivider: false, entries: [] };
  };

  entries.forEach((entry) => {
    if (entry.kind === "label") {
      flush(false);
      current.title = entry.title;
      return;
    }
    if (entry.kind === "separator") {
      flush(true);
      return;
    }
    current.entries.push(entry);
  });
  flush(false);

  return groups;
};

export interface DropdownMenuProps {
  /** Radix defaulted to modal, which blocks page scroll while the menu is open. */
  modal?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}

const ITEM_CLASS = cn(
  "flex cursor-pointer flex-row items-center justify-start gap-2 rounded-sm px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[focus-visible]:ring-2 data-[focus-visible]:ring-inset data-[focus-visible]:ring-ring",
  "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
  "disabled:cursor-not-allowed disabled:opacity-50",
  TOUCH_TARGET_HEIGHT,
);

type AriaPlacement = NonNullable<React.ComponentProps<typeof AriaPopover>["placement"]>;

const DropdownMenu = ({ modal = true, open, onOpenChange, children }: DropdownMenuProps) => {
  let trigger: React.ReactElement | null = null;
  let content: DropdownMenuContentProps | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === DropdownMenuTrigger) trigger = (child.props as DropdownMenuTriggerProps).children;
    if (child.type === DropdownMenuContent) content = child.props as DropdownMenuContentProps;
  });

  if (!trigger) return null;

  const entries = collectEntries(content?.children);
  const groups = groupEntries(entries);
  const checkboxes = entries.filter((entry): entry is Extract<Entry, { kind: "checkbox" }> => entry.kind === "checkbox");
  const hasCheckboxes = checkboxes.length > 0;

  const align = content?.align ?? DEFAULT_ALIGN;
  const placement: AriaPlacement = align === "center" ? "bottom" : `bottom ${align}`;

  const renderItem = (entry: Entry) => {
    if (entry.kind === "checkbox") {
      return (
        <AriaMenuItem
          key={entry.key}
          id={entry.key}
          isDisabled={entry.props.disabled}
          textValue={entry.props.textValue}
          className={cn(ITEM_CLASS, entry.props.className)}
        >
          {({ isSelected }) => (
            <>
              <span className="flex min-w-0 flex-1 flex-row items-center justify-start gap-2">{entry.props.children}</span>
              {isSelected && <Check aria-hidden className="size-4 shrink-0 ms-auto" />}
            </>
          )}
        </AriaMenuItem>
      );
    }
    if (entry.kind === "item") {
      return (
        <AriaMenuItem
          key={entry.key}
          id={entry.key}
          href={entry.props.href}
          isDisabled={entry.props.disabled}
          textValue={entry.props.textValue}
          // Dispatch from the menu action only, once per activation.
          onAction={() => entry.props.onClick?.()}
          className={cn(ITEM_CLASS, entry.props.className)}
        >
          {entry.props.children}
        </AriaMenuItem>
      );
    }
    return null;
  };

  return (
    <AriaMenuTrigger isOpen={open} onOpenChange={onOpenChange}>
      <Pressable>{trigger}</Pressable>
      <AriaPopover
        placement={placement}
        offset={content?.sideOffset}
        isNonModal={!modal}
        // ui-audit-ignore-next-line focus-outline-removed -- popover wrapper only positions the menu; React Aria moves focus into the menu items
        className="z-[70] outline-none"
      >
        <AriaMenu
          className={cn(
            // ui-audit-ignore-next-line focus-outline-removed -- menu container hands focus to its items; the focused item draws the ring
            "min-w-[8rem] max-h-[min(24rem,var(--available-height,24rem))] overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-float outline-none",
            content?.className,
            content?.menuClassName,
          )}
          // The columns menu is toggled several times in a row; closing on each pick
          // would make that several round trips through the trigger.
          selectionMode={hasCheckboxes ? "multiple" : "none"}
          shouldCloseOnSelect={!hasCheckboxes}
          selectedKeys={hasCheckboxes ? checkboxes.filter((entry) => entry.props.checked).map((entry) => entry.key) : undefined}
          onSelectionChange={(keys) => {
            if (!hasCheckboxes) return;
            const selected = keys === "all" ? new Set(checkboxes.map((entry) => entry.key)) : new Set(Array.from(keys).map(String));
            checkboxes.forEach((entry) => {
              const next = selected.has(entry.key);
              if (next !== Boolean(entry.props.checked)) entry.props.onCheckedChange?.(next);
            });
          }}
        >
          {groups.length === 1 && groups[0].title === undefined && !groups[0].showDivider
            ? groups[0].entries.map(renderItem)
            : groups.flatMap((group, index) => [
                <AriaMenuSection key={`section-${index}`}>
                  {group.title !== undefined && (
                    <AriaHeader className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{group.title}</AriaHeader>
                  )}
                  {group.entries.map(renderItem)}
                </AriaMenuSection>,
                ...(group.showDivider ? [<AriaSeparator key={`divider-${index}`} className="-mx-1 my-1 h-px bg-border" />] : []),
              ])}
        </AriaMenu>
      </AriaPopover>
    </AriaMenuTrigger>
  );
};

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
};
