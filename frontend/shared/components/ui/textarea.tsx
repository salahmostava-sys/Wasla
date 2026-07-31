import * as React from "react";
import { Textarea as HeroTextarea, type TextAreaProps as HeroTextareaProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Textarea, wired the same way as `input.tsx` — see that file for why the
 * outer slots are `display: contents` and why `className` targets the field box
 * rather than the element inside it.
 *
 * Two HeroUI behaviours are switched off so the existing call sites keep working:
 *
 *  - **Autosize.** HeroUI grows a textarea to fit its content between `minRows` and
 *    `maxRows`, and drives the height from JS — which means it ignores `rows`. Every
 *    call site here sets `rows` (2, 3, 4 and 6), so autosize would quietly collapse
 *    all of them to HeroUI's default 3-row minimum. `disableAutosize` hands height
 *    back to the `rows` attribute.
 *  - **`resize-none`.** HeroUI locks the resize handle because it owns the height;
 *    with autosize off there is nothing to protect, and two call sites explicitly
 *    ask for `resize-y`. Those pass it through `inputClassName`, since `resize` only
 *    means something on the `<textarea>` itself.
 */

/** The app's field box. `rounded-md` displaces HeroUI's `rounded-medium` on merge. */
const FIELD_CHROME = [
  "min-h-[80px] w-full rounded-md border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 shadow-none",
  "ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
  "data-[hover=true]:bg-[var(--ds-field-bg)] group-data-[focus=true]:bg-[var(--ds-field-bg)]",
  "group-data-[focus=true]:border-[var(--ds-field-border)]",
  "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50",
].join(" ");

export type TextareaProps = Omit<
  HeroTextareaProps,
  // `color` goes for the same reason as in input.tsx: the chrome is painted from
  // design tokens, so HeroUI's colour variants are inert, and the name collides with
  // the legacy `color` DOM attribute.
  "isDisabled" | "isReadOnly" | "isRequired" | "classNames" | "color" | "size"
> & {
  disabled?: boolean;
  /**
   * HeroUI drops `rows` from its prop type because autosize normally owns the
   * height. With `disableAutosize` set it is honoured again — and it does reach the
   * `<textarea>`, since react-aria's `filterDOMProps` passes it through — so it is
   * added back here for the five call sites that size themselves that way.
   */
  rows?: number;
  /** Classes for the `<textarea>` element itself, for the cases that need it (`resize-*`). */
  inputClassName?: string;
};

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, inputClassName, disabled, ...props }, ref) => (
    <HeroTextarea
      ref={ref}
      variant="bordered"
      disableAutosize
      isDisabled={disabled}
      classNames={{
        base: "contents",
        mainWrapper: "contents",
        inputWrapper: cn(FIELD_CHROME, className),
        innerWrapper: "h-full",
        input: cn("resize-none text-sm placeholder:text-muted-foreground", inputClassName),
      }}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export { Textarea };
