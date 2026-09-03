import * as React from "react";
import { Tooltip as HeroTooltip } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Tooltip under the `Tooltip / TooltipTrigger / TooltipContent` API.
 *
 * The two libraries invert the shape: the previous API described a tooltip as a
 * parent with two sibling children, while HeroUI's takes the tooltip body as a
 * `content` prop and wraps the trigger. So `Tooltip` here reads its two children —
 * the trigger element, and the content along with its position and class props — and
 * hands them to HeroUI in its own shape. `TooltipTrigger` and `TooltipContent` are
 * therefore markers: they carry props for `Tooltip` to read and never render alone.
 *
 * `delay` defaults to 700ms because that was Radix's `delayDuration` default, which
 * every call site relied on. HeroUI's own default is 0, which would pop a tooltip the
 * instant the pointer crossed the trigger.
 */

type Align = "start" | "center" | "end";
type Side = "top" | "right" | "bottom" | "left";

/** Radix's defaults, and so this adapter's. */
const DEFAULT_SIDE: Side = "top";
const DEFAULT_DELAY_MS = 700;
// HeroUI's animated tooltip can schedule a LazyMotion state update after jsdom
// tears down a test environment. Keep production motion intact while making
// test cleanup deterministic, matching the Button adapter's test guard.
const disableAnimationInTests = import.meta.env.MODE === "test";

const placementFor = (side: Side, align: Align) => (align === "center" ? side : (`${side}-${align}` as const));

/**
 * HeroUI sets the delay per tooltip, with no provider. This one is kept because the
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
  /** Accepted and ignored: HeroUI always wraps the child rather than rendering a box. */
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

  return (
    <HeroTooltip
      isOpen={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      delay={delayDuration ?? providerDelay ?? DEFAULT_DELAY_MS}
      placement={placementFor(side ?? DEFAULT_SIDE, align ?? "center")}
      offset={sideOffset}
      disableAnimation={disableAnimationInTests}
      classNames={{
        content: cn("rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-card", className),
      }}
      // HeroUI takes the body as a prop, so anything the previous API set as an
      // attribute on the content element — `dir="rtl"` on the one Arabic tooltip that
      // needs it — has to travel with the body instead of alongside it.
      content={
        bodyNeedsWrapper ? (
          <div dir={dir} {...rest}>
            {body}
          </div>
        ) : (
          body
        )
      }
    >
      {trigger}
    </HeroTooltip>
  );
};

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
