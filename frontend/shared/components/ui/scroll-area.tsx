import * as React from "react";
import { ScrollShadow } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's ScrollShadow under the `ScrollArea` name.
 *
 * Two real differences from the Radix scroll area this replaces:
 *
 *  - **One element instead of three.** Radix wrapped an overflow-hidden root around a
 *    viewport around the content; ScrollShadow *is* the scroll container. That
 *    simplifies `className`, which now lands on the element that actually scrolls —
 *    so the `h-44`, `h-[250px]` and `max-h-[400px]` call sites keep working, and the
 *    `relative overflow-hidden` the old root needed is gone.
 *  - **Native scrollbars.** Radix hid the platform scrollbar and drew a styled one,
 *    which is why there used to be a separate `ScrollBar` component to place inside.
 *    HeroUI fades the content out at the scrollable edge instead and leaves the
 *    scrollbar to the platform, so `ScrollBar` no longer exists and the two call sites
 *    that rendered one now pass `orientation="horizontal"` here instead.
 *
 * `orientation` matters more than it looks: it decides which axis gets `overflow-auto`
 * at all, so a horizontally-scrolling table left on the default would simply not
 * scroll.
 */
export interface ScrollAreaProps extends React.ComponentPropsWithoutRef<"div"> {
  orientation?: "vertical" | "horizontal";
}

const ScrollShadowSlot = ScrollShadow as unknown as React.ForwardRefExoticComponent<
  ScrollAreaProps & React.RefAttributes<HTMLDivElement>
>;

const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ className, orientation = "vertical", ...props }, ref) => (
    <ScrollShadowSlot ref={ref} orientation={orientation} className={cn("rounded-[inherit]", className)} {...props} />
  ),
);
ScrollArea.displayName = "ScrollArea";

export { ScrollArea };
