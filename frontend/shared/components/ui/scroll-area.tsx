import * as React from "react";

import { cn } from "@shared/lib/utils";

/**
 * A plain scroll container — no component library involved. `className` lands on the
 * element that actually scrolls, so the `h-44`, `h-[250px]` and `max-h-[400px]` call
 * sites size it directly; the platform draws the scrollbar.
 *
 * `orientation` decides which axis gets `overflow-auto` at all, so a
 * horizontally-scrolling table left on the default would simply not scroll.
 */
export interface ScrollAreaProps extends React.ComponentPropsWithoutRef<"div"> {
  orientation?: "vertical" | "horizontal";
}

const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ className, orientation = "vertical", ...props }, ref) => (
    <div
      ref={ref}
      data-orientation={orientation}
      className={cn(
        "rounded-[inherit]",
        orientation === "vertical" ? "overflow-y-auto" : "overflow-x-auto",
        className,
      )}
      {...props}
    />
  ),
);
ScrollArea.displayName = "ScrollArea";

export { ScrollArea };
