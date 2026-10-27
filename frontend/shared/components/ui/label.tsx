import * as React from "react";
import { cva } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

const labelVariants = cva("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70");

/**
 * The one primitive with no React Aria counterpart.
 *
 * React Aria has no standalone Label: its form controls render their own label from a
 * `label` prop, and this app pairs a separate `<Label htmlFor>` with a control in
 * ~26 places (including the React Aria-backed inputs, where `htmlFor` targets the
 * real `<input id>`). So this stays a native `<label>` rather than being deleted
 * or faked out of some React Aria component's label slot.
 *
 * The `onMouseDown` guard is carried over from the Radix implementation this
 * replaces: without it, double-clicking a label selects the surrounding text
 * instead of just toggling the control, which is noticeable on the checkbox rows
 * in settings. `event.detail > 1` is the second click of a double-click, and
 * `defaultPrevented` is checked first so a caller's own handler still wins.
 *
 * `required` draws the visual `*` marker. It is `aria-hidden` on purpose: a screen
 * reader would otherwise read "star", and the requirement belongs on the control as
 * `aria-required` (which `Input`, `Textarea` and `BaseInput` set from `required`).
 */
export interface LabelProps extends React.ComponentPropsWithoutRef<"label"> {
  required?: boolean;
}

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, onMouseDown, required, children, id, htmlFor, ...props }, ref) => (
    <label
      ref={ref}
      // A predictable id lets a Select trigger name itself with aria-labelledby.
      id={id ?? (htmlFor ? `${htmlFor}-label` : undefined)}
      htmlFor={htmlFor}
      className={cn(labelVariants(), className)}
      onMouseDown={(event) => {
        onMouseDown?.(event);
        if (!event.defaultPrevented && event.detail > 1) event.preventDefault();
      }}
      {...props}
    >
      {children}
      {required && (
        <span aria-hidden="true" data-slot="required-marker" className="ms-0.5 text-destructive">
          *
        </span>
      )}
    </label>
  ),
);
Label.displayName = "Label";

export { Label };
