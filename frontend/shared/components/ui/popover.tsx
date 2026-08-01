import * as React from "react";
import {
  Popover as HeroPopover,
  PopoverContent as HeroPopoverContent,
  PopoverTrigger as HeroPopoverTrigger,
  usePopoverContext,
} from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Popover under the `Popover / PopoverTrigger / PopoverContent` API the
 * app's six call sites use. The three components line up almost one-to-one; what
 * needs translating is where the position is declared, and two defaults.
 *
 * ── Position ─────────────────────────────────────────────────────────────────
 * The previous API declared position on the *content* (`side` + `align`, from
 * Radix). HeroUI declares it on the *root*, as a single `placement` string. Rather
 * than move the props at every call site, `Popover` reads them off its
 * `PopoverContent` child and composes the placement — see `readPlacement`. The
 * content is always a direct child, so there is nothing to search recursively.
 *
 * ── Modality ─────────────────────────────────────────────────────────────────
 * Radix popovers are non-modal by default; HeroUI's are modal and block page
 * scroll. Left alone, every filter popover in the tables would lock the page behind
 * it. `modal` therefore defaults to `false` here and drives both HeroUI flags.
 *
 * ── Trigger width ────────────────────────────────────────────────────────────
 * `--popover-trigger-width` replaces Radix's `--radix-popover-trigger-width`, which
 * one call site uses to size a picker panel to its button. HeroUI has no equivalent,
 * so the content measures the trigger itself — it can reach it through
 * `usePopoverContext().triggerRef`, and a `ResizeObserver` keeps the value current
 * if the trigger reflows while the panel is open.
 */

type Align = "start" | "center" | "end";
type Side = "top" | "right" | "bottom" | "left";

/** Radix's default position, and so this adapter's. */
const DEFAULT_SIDE: Side = "bottom";
const DEFAULT_ALIGN: Align = "center";

const placementFor = (side: Side, align: Align) => (align === "center" ? side : (`${side}-${align}` as const));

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

/**
 * Lifts the position props from the `PopoverContent` child up to the root, where
 * HeroUI wants them. Returns the defaults when there is no content child yet —
 * which is the normal state while the popover is closed.
 */
const readPlacement = (children: React.ReactNode) => {
  let side: Side = DEFAULT_SIDE;
  let align: Align = DEFAULT_ALIGN;
  let offset: number | undefined;

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<PopoverContentProps>(child) || child.type !== PopoverContent) return;
    side = child.props.side ?? side;
    align = child.props.align ?? align;
    offset = child.props.sideOffset ?? offset;
  });

  return { placement: placementFor(side, align), offset };
};

const Popover = ({ open, defaultOpen, onOpenChange, modal = false, children }: PopoverProps) => {
  const { placement, offset } = readPlacement(children);

  return (
    <HeroPopover
      isOpen={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      offset={offset}
      isNonModal={!modal}
      shouldBlockScroll={modal}
      // HeroUI shrinks the trigger slightly while the panel is open. The triggers here
      // are table headers and inline cell editors, where a scale animation reads as
      // the layout twitching.
      triggerScaleOnOpen={false}
    >
      {/* HeroUI types this slot as an array (it expects a trigger plus content), so a
          single ReactNode does not satisfy it even when two children were passed. */}
      {React.Children.toArray(children)}
    </HeroPopover>
  );
};

/**
 * `asChild` is accepted and ignored: HeroUI's trigger always clones its single child
 * rather than rendering a wrapper, which is what `asChild` asked Radix to do. Keeping
 * the prop means the call sites did not have to change; dropping it from the type
 * would have been a lie in the other direction, since the behaviour it requested is
 * now unconditional.
 */
export interface PopoverTriggerProps {
  asChild?: boolean;
  children: React.ReactElement;
}

const PopoverTrigger = ({ children }: PopoverTriggerProps) => <HeroPopoverTrigger>{children}</HeroPopoverTrigger>;

/** Tracks the trigger's rendered width so content can size itself to match. */
const useTriggerWidth = () => {
  const { triggerRef } = usePopoverContext();
  const [width, setWidth] = React.useState<number>();

  React.useLayoutEffect(() => {
    const node = triggerRef?.current;
    if (!node) return;

    const measure = () => setWidth(node.offsetWidth);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [triggerRef]);

  return width;
};

/**
 * HeroUI builds `PopoverContent` with its own polymorphic `forwardRef`, whose public
 * prop type omits `ref`. Retyped once here as what it renders as: a div that takes one.
 */
const ContentSlot = HeroPopoverContent as unknown as React.ForwardRefExoticComponent<
  React.ComponentPropsWithoutRef<"div"> & React.RefAttributes<HTMLDivElement>
>;

const PopoverContent = React.forwardRef<HTMLDivElement, PopoverContentProps>(
  ({ className, style, side: _side, align: _align, sideOffset: _sideOffset, ...props }, ref) => {
    const triggerWidth = useTriggerWidth();

    return (
      <ContentSlot
        ref={ref}
        className={cn("w-72 rounded-md border bg-popover p-4 text-popover-foreground", className)}
        style={{
          ...style,
          ...(triggerWidth === undefined ? {} : { "--popover-trigger-width": `${triggerWidth}px` }),
        }}
        {...props}
      />
    );
  },
);
PopoverContent.displayName = "PopoverContent";

export { Popover, PopoverTrigger, PopoverContent };
