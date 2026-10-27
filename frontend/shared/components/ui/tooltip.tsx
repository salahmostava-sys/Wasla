import * as React from "react";
import { Focusable, Tooltip as AriaTooltip, TooltipTrigger as AriaTooltipTrigger } from "react-aria-components";

import { cn } from "@shared/lib/utils";

/**
 * React Aria Components' Tooltip under the `Tooltip / TooltipTrigger / TooltipContent`
 * API.
 *
 * The previous API described a tooltip as a parent with two sibling children; React
 * Aria's `TooltipTrigger` is the same shape (trigger + `Tooltip`), so `Tooltip` here
 * reads its two children — the trigger element, and the content along with its
 * position and class props — and renders them as one. `TooltipTrigger` and
 * `TooltipContent` are markers: they carry props for `Tooltip` to read and never
 * render alone.
 *
 * The trigger is wrapped in React Aria's `Focusable`, which hands the hover/focus
 * handlers to any child that forwards a ref and its props — the app's own `Button`
 * is a plain `<button>` and would otherwise never open its tooltip.
 *
 * `delay` defaults to 700ms because that was Radix's `delayDuration` default, which
 * every call site relied on; React Aria's own default is 1500ms.
 */

type Align = "start" | "center" | "end";
type Side = "top" | "right" | "bottom" | "left";

/** Radix's defaults, and so this adapter's. */
const DEFAULT_SIDE: Side = "top";
const DEFAULT_DELAY_MS = 700;
type AriaPlacement = NonNullable<React.ComponentProps<typeof AriaTooltip>["placement"]>;

/** React Aria spells off-centre placements `top start` / `left top`, not `top-start`. */
const placementFor = (side: Side, align: Align): AriaPlacement => {
  if (align === "center") return side;
  if (side === "top" || side === "bottom") return `${side} ${align}`;
  return `${side} ${align === "start" ? "top" : "bottom"}`;
};

/**
 * React Aria sets the delay per tooltip, with no provider. This one is kept because the
 * call sites use it for exactly that — App.tsx wraps the whole tree so tooltips work
 * at all, while the two table files wrap individual tooltips to shorten the delay to
 * 120–150ms. It carries `delayDuration` down through context so those keep applying;
 * a nested provider overrides an outer one, as it did before.
 */
const TooltipDelayContext = React.createContext<number | undefined>(undefined);

export interface TooltipProviderProps {
  delayDuration?: number;
  children?: React.ReactNode;
}

const TooltipProvider = ({ delayDuration, children }: TooltipProviderProps) => (
  <TooltipDelayContext.Provider value={delayDuration}>{children}</TooltipDelayContext.Provider>
);

export interface TooltipContentProps extends React.ComponentPropsWithoutRef<"div"> {
  side?: Side;
  align?: Align;
  sideOffset?: number;
}

/** Marker: `Tooltip` reads these props rather than rendering them. */
const TooltipContent = (_props: TooltipContentProps) => null;
TooltipContent.displayName = "TooltipContent";

export interface TooltipTriggerProps {
  /** Accepted and ignored: the child is always wrapped rather than rendered inside a box. */
  asChild?: boolean;
  children: React.ReactNode;
}

/** Marker: `Tooltip` reads these props rather than rendering them. */
const TooltipTrigger = (_props: TooltipTriggerProps) => null;
TooltipTrigger.displayName = "TooltipTrigger";

export interface TooltipProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  delayDuration?: number;
  children?: React.ReactNode;
}

const Tooltip = ({ open, defaultOpen, onOpenChange, delayDuration, children }: TooltipProps) => {
  const providerDelay = React.useContext(TooltipDelayContext);
  let trigger: React.ReactNode = null;
  let content: TooltipContentProps | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === TooltipTrigger) trigger = (child.props as TooltipTriggerProps).children;
    if (child.type === TooltipContent) content = child.props as TooltipContentProps;
  });

  const { className, children: body, side, align, sideOffset, dir, ...rest } = content ?? {};
  const bodyNeedsWrapper = dir !== undefined || Object.keys(rest).length > 0;

  if (!React.isValidElement(trigger)) return null;

  return (
    <AriaTooltipTrigger
      isOpen={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      delay={delayDuration ?? providerDelay ?? DEFAULT_DELAY_MS}
    >
      <Focusable>{trigger}</Focusable>
      <AriaTooltip
        placement={placementFor(side ?? DEFAULT_SIDE, align ?? "center")}
        offset={sideOffset}
        className={cn(
          "z-50 rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-float",
          className,
        )}
      >
        {/* Anything the previous API set as an attribute on the content element —
            `dir="rtl"` on the one Arabic tooltip that needs it — travels with the body. */}
        {bodyNeedsWrapper ? (
          <div dir={dir} {...rest}>
            {body}
          </div>
        ) : (
          body
        )}
      </AriaTooltip>
    </AriaTooltipTrigger>
  );
};

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
