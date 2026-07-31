import * as React from "react";
import { cva } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

const labelVariants = cva("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70");

/**
 * The one primitive with no HeroUI counterpart.
 *
 * HeroUI has no standalone Label: its form controls render their own label from a
 * `label` prop, and this app pairs a separate `<Label htmlFor>` with a control in
 * ~26 places (including the HeroUI-backed inputs, where `htmlFor` targets the
 * real `<input id>`). So this stays a native `<label>` rather than being deleted
 * or faked out of some HeroUI component's label slot.
 *
 * The `onMouseDown` guard is carried over from the Radix implementation this
 * replaces: without it, double-clicking a label selects the surrounding text
 * instead of just toggling the control, which is noticeable on the checkbox rows
 * in settings. `event.detail > 1` is the second click of a double-click, and
 * `defaultPrevented` is checked first so a caller's own handler still wins.
 */
const Label = React.forwardRef<HTMLLabelElement, React.ComponentPropsWithoutRef<"label">>(
  ({ className, onMouseDown, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(labelVariants(), className)}
      onMouseDown={(event) => {
        onMouseDown?.(event);
        if (!event.defaultPrevented && event.detail > 1) event.preventDefault();
      }}
      {...props}
    />
  ),
);
Label.displayName = "Label";

export { Label };
