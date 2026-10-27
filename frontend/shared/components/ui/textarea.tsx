import * as React from "react";
import { TextArea as AriaTextArea } from "react-aria-components";

import { cn } from "@shared/lib/utils";
import { TEXTAREA_NATIVE_CHROME } from "@shared/components/ui/field-chrome";

/**
 * React Aria Components' `TextArea` — a real `<textarea>` — carrying the same field
 * chrome as `input.tsx` directly on the element (see that file for why there is no
 * wrapper and why the focus ring is `focus-within:`).
 *
 * Height comes from the `rows` attribute plus the chrome's 80px floor — there is no
 * JS autosize, which React Aria's version had to be told to switch off because it
 * ignored `rows`. `resize-none` is the default; the two call sites that want
 * `resize-y` pass it through `className` / `inputClassName`, either of which wins
 * over the default via tailwind-merge.
 */
export type TextareaProps = Omit<React.ComponentPropsWithoutRef<"textarea">, "color"> & {
  disabled?: boolean;
  /** Alias of `className`, kept for call sites written against the old wrapper split. */
  inputClassName?: string;
};

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, inputClassName, disabled, required, ...props }, ref) => (
    <AriaTextArea
      ref={ref}
      disabled={disabled}
      required={required}
      // Same rule as Input: `required` is announced, a caller's `aria-required` wins.
      aria-required={required ? true : undefined}
      className={cn(TEXTAREA_NATIVE_CHROME, "resize-none", className, inputClassName)}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export { Textarea };
