import * as React from "react";
import {
  Dropdown as HeroDropdown,
  DropdownItem as HeroDropdownItem,
  DropdownMenu as HeroDropdownMenu,
  DropdownSection as HeroDropdownSection,
  DropdownTrigger as HeroDropdownTrigger,
} from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Dropdown under the `DropdownMenu / DropdownMenuTrigger /
 * DropdownMenuContent / DropdownMenuItem` API — 14 call sites.
 *
 * ── Why this is an assembler ──────────────────────────────────────────────────
 * Like the select, HeroUI's menu is a react-stately collection: it wants `DropdownItem`
 * children keyed by `key`, and it will not look through a wrapper to find them. The
 * previous API described a flat list where a `DropdownMenuLabel` was a heading, a
 * `DropdownMenuSeparator` was a rule, and both were siblings of the items rather than
 * containers.
 *
 * HeroUI has no standalone label or separator: a heading is a `DropdownSection`'s
 * `title`, and a rule is a section's `showDivider`. So `DropdownMenu` reads the flat
 * list and groups it — a label opens a new titled section, a separator closes the
 * current section with a divider after it. When a menu has neither (10 of the 14 do
 * not), the items are emitted directly with no section wrapper.
 *
 * ── Checkbox items ───────────────────────────────────────────────────────────
 * A collection item cannot own its checked state; selection belongs to the menu. So a
 * menu containing `DropdownMenuCheckboxItem`s switches to `selectionMode="multiple"`,
 * reports its checked keys through `selectedKeys`, and translates HeroUI's single
 * `onSelectionChange` back into the per-item `onCheckedChange` calls the call site
 * expects. `closeOnSelect` goes off for those menus, which is what the previous code
 * achieved by calling `preventDefault()` in `onSelect` — the columns menu is meant to
 * stay open while several columns are toggled.
 *
 * ── Navigation items ─────────────────────────────────────────────────────────
 * `href` replaces the `asChild`-plus-`<Link>` pattern. It routes client-side rather
 * than reloading the page, because `HeroUiProvider` is already wired to react-router's
 * `navigate` and `useHref` — that wiring exists for exactly this.
 */

type Align = "start" | "center" | "end";

/** Radix's default menu position, and so this adapter's. */
const DEFAULT_ALIGN: Align = "start";

export interface DropdownMenuItemProps {
  /** Called once when HeroUI reports the menu action for this item. */
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** Navigates client-side, replacing the previous `asChild` + router `<Link>`. */
  href?: string;
  children?: React.ReactNode;
  /** Accessible label for items whose visual content is not plain text. */
  textValue?: string;
}

/** Marker: `DropdownMenu` rebuilds these as HeroUI collection items. */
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
  /** Accepted and ignored — HeroUI's trigger always clones its child. */
  asChild?: boolean;
  children: React.ReactElement;
}

/** Marker: `DropdownMenu` renders this child as the trigger. */
const DropdownMenuTrigger = (_props: DropdownMenuTriggerProps) => null;
DropdownMenuTrigger.displayName = "DropdownMenuTrigger";

export interface DropdownMenuContentProps {
  className?: string;
  /** Classes for HeroUI's internal menu container when items need their own scroll region. */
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

const DropdownMenu = ({ modal = true, open, onOpenChange, children }: DropdownMenuProps) => {
  let trigger: React.ReactElement | null = null;
  let content: DropdownMenuContentProps | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === DropdownMenuTrigger) trigger = (child.props as DropdownMenuTriggerProps).children;
    if (child.type === DropdownMenuContent) content = child.props as DropdownMenuContentProps;
  });

  const entries = collectEntries(content?.children);
  const groups = groupEntries(entries);
  const checkboxes = entries.filter((entry): entry is Extract<Entry, { kind: "checkbox" }> => entry.kind === "checkbox");
  const hasCheckboxes = checkboxes.length > 0;

  const align = content?.align ?? DEFAULT_ALIGN;
  const placement = align === "center" ? "bottom" : (`bottom-${align}` as const);

  const renderItem = (entry: Entry) => {
    if (entry.kind === "checkbox") {
      return (
        <HeroDropdownItem
          key={entry.key}
          isDisabled={entry.props.disabled}
          textValue={entry.props.textValue}
          className={cn("flex flex-row items-center gap-2 text-start justify-start", entry.props.className)}
          classNames={{
            base: "flex flex-row items-center gap-2 text-start justify-start",
            wrapper: "flex flex-row items-center gap-2 text-start justify-start",
            title: "flex flex-row items-center gap-2 text-start justify-start",
          }}
        >
          {entry.props.children}
        </HeroDropdownItem>
      );
    }
    if (entry.kind === "item") {
      return (
        <HeroDropdownItem
          key={entry.key}
          href={entry.props.href}
          isDisabled={entry.props.disabled}
          textValue={entry.props.textValue}
          className={cn("flex flex-row items-center gap-2 text-start justify-start", entry.props.className)}
          classNames={{
            base: "flex flex-row items-center gap-2 text-start justify-start",
            wrapper: "flex flex-row items-center gap-2 text-start justify-start",
            title: "flex flex-row items-center gap-2 text-start justify-start",
          }}
        >
          {entry.props.children}
        </HeroDropdownItem>
      );
    }
    return null;
  };

  return (
    <HeroDropdown
      isOpen={open}
      onOpenChange={onOpenChange}
      placement={placement}
      offset={content?.sideOffset}
      shouldBlockScroll={modal}
      classNames={{ content: cn("min-w-[8rem] rounded-md border bg-popover p-1 text-popover-foreground", content?.className) }}
    >
      <HeroDropdownTrigger>{trigger}</HeroDropdownTrigger>
      <HeroDropdownMenu
        classNames={{ base: content?.menuClassName }}
        // Dispatch from the menu action only. Item onPress also participates in
        // selection, which invokes actions twice in HeroUI 2.8 mixed menus.
        onAction={(key) => {
          const action = entries.find((entry) => entry.kind === "item" && entry.key === String(key));
          if (action?.kind === "item" && !action.props.disabled) action.props.onClick?.();
        }}
        selectionMode={hasCheckboxes ? "multiple" : "none"}
        selectedKeys={hasCheckboxes ? checkboxes.filter((entry) => entry.props.checked).map((entry) => entry.key) : undefined}
        // The columns menu is toggled several times in a row; closing on each pick would
        // make that four round trips through the trigger.
        closeOnSelect={!hasCheckboxes}
        onSelectionChange={(keys) => {
          if (!hasCheckboxes) return;
          const selected = new Set(Array.from(keys as Set<React.Key>).map(String));
          checkboxes.forEach((entry) => {
            const next = selected.has(entry.key);
            if (next !== Boolean(entry.props.checked)) entry.props.onCheckedChange?.(next);
          });
        }}
        itemClasses={{
          base: "rounded-sm px-2 py-1.5 text-sm data-[hover=true]:bg-accent data-[hover=true]:text-accent-foreground flex flex-row items-center gap-2 text-start justify-start",
          wrapper: "flex flex-row items-center gap-2 text-start justify-start",
          title: "flex flex-row items-center gap-2 text-start justify-start",
        }}
      >
        {groups.length === 1 && groups[0].title === undefined && !groups[0].showDivider
          ? groups[0].entries.map(renderItem)
          : groups.map((group, index) => (
              <HeroDropdownSection
                key={`section-${index}`}
                title={group.title as string | undefined}
                showDivider={group.showDivider}
              >
                {group.entries.map(renderItem)}
              </HeroDropdownSection>
            ))}
      </HeroDropdownMenu>
    </HeroDropdown>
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
