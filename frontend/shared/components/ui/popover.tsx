import * as React from "react";
import {
  Dialog as AriaDialog,
  DialogTrigger as AriaDialogTrigger,
  Popover as AriaPopover,
  Pressable,
} from "react-aria-components";

import { cn } from "@shared/lib/utils";

/**
 * React Aria Components' Popover under the `Popover / PopoverTrigger / PopoverContent`
 * API the app's six call sites use. A React Aria popover is a `DialogTrigger` holding
 * a trigger and a `Popover` that holds a `Dialog`; this adapter assembles that from
 * the Radix-shaped tree.
 *
 * ── Position ─────────────────────────────────────────────────────────────────
 * The previous API declared position on the *content* (`side` + `align`); React
 * Aria declares it on the popover as one `placement` string. `Popover` reads
 * `side` / `align` / `sideOffset` off its `PopoverContent` child and composes it.
 *
 * ── Modality ─────────────────────────────────────────────────────────────────
 * Radix popovers are non-modal by default and every filter popover in the tables
 * relies on that: a modal one would lock the page behind it. `modal` therefore
 * defaults to `false` and drives `isNonModal`.
 *
 * ── Trigger ──────────────────────────────────────────────────────────────────
 * The app's `Button` is a plain `<button>`, which React Aria cannot hand press
 * handlers to on its own, so the trigger is wrapped in `Pressable`.
 *
 * ── Trigger width ────────────────────────────────────────────────────────────
 * `--popover-trigger-width` replaces Radix's `--radix-popover-trigger-width`, which
 * one call site uses to size a picker panel to its button. React Aria exposes the
 * same measurement as `--trigger-width`, which is forwarded under the old name.
 */

type Align = "start" | "center" | "end";
type Side = "top" | "right" | "bottom" | "left";

/** Radix's default position, and so this adapter's. */
const DEFAULT_SIDE: Side = "bottom";
const DEFAULT_ALIGN: Align = "center";

type AriaPlacement = NonNullable<React.ComponentProps<typeof AriaPopover>["placement"]>;

/** React Aria spells off-centre placements `top start` / `left top`, not `top-start`. */
const placementFor = (side: Side, align: Align): AriaPlacement => {
  if (align === "center") return side;
  if (side === "top" || side === "bottom") return `${side} ${align}`;
  return `${side} ${align === "start" ? "top" : "bottom"}`;
};

export interface PopoverContentProps extends React.ComponentPropsWithoutRef<"div"> {
  side?: Side;
  align?: Align;
  sideOffset?: number;
}

export interface PopoverProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Non-modal by default, matching the behaviour the call sites were written against. */
  modal?: boolean;
  children?: React.ReactNode;
}

/** Marker: `Popover` reads the trigger element off this. */
export interface PopoverTriggerProps {
  /** Accepted and ignored: the trigger element is always used directly, which is what `asChild` asked Radix for. */
  asChild?: boolean;
  children: React.ReactElement;
}

const PopoverTrigger = (_props: PopoverTriggerProps) => null;
PopoverTrigger.displayName = "PopoverTrigger";

/** Marker: `Popover` reads these props rather than rendering them. */
const PopoverContent = (_props: PopoverContentProps) => null;
PopoverContent.displayName = "PopoverContent";

const Popover = ({ open, defaultOpen, onOpenChange, modal = false, children }: PopoverProps) => {
  let trigger: React.ReactElement | undefined;
  let content: PopoverContentProps | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === PopoverTrigger) trigger = (child.props as PopoverTriggerProps).children;
    if (child.type === PopoverContent) content = child.props as PopoverContentProps;
  });

  if (!trigger) return null;
  const { className, side, align, sideOffset, children: body, ...rest } = content ?? {};
  const triggerProps = trigger.props as { "aria-label"?: string; title?: string };
  const triggerLabel = triggerProps["aria-label"] ?? triggerProps.title;

  return (
    <AriaDialogTrigger isOpen={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <Pressable>{trigger as React.ReactElement<React.DOMAttributes<HTMLElement>, string>}</Pressable>
      <AriaPopover
        placement={placementFor(side ?? DEFAULT_SIDE, align ?? DEFAULT_ALIGN)}
        offset={sideOffset}
        isNonModal={!modal}
        // ui-audit-ignore-next-line focus-outline-removed -- popover wrapper only positions the dialog; React Aria focuses the dialog or its first tabbable child
        className="z-50 outline-none"
        style={{ "--popover-trigger-width": "var(--trigger-width)" } as React.CSSProperties}
      >
        <AriaDialog
          // React Aria warns about an unnamed dialog; the trigger's own label is the
          // nearest honest name for what it opens.
          aria-label={rest["aria-label"] ?? triggerLabel}
          {...(rest as Omit<typeof rest, "role">)}
          // ui-audit-ignore-next-line focus-outline-removed -- the dialog is a focus-scope container; focus lands on its tabbable children, which carry their own rings
          className={cn("w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-float outline-none", className)}
        >
          {body}
        </AriaDialog>
      </AriaPopover>
    </AriaDialogTrigger>
  );
};

export { Popover, PopoverTrigger, PopoverContent };
