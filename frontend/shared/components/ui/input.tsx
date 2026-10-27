import * as React from "react";
import { Input as AriaInput } from "react-aria-components";

import { cn } from "@shared/lib/utils";
import { INPUT_CHROME } from "@shared/components/ui/field-chrome";

/**
 * React Aria Components' `Input` — a real `<input>` — carrying this app's field
 * chrome directly, so `className` styles the visible field exactly as it did when
 * this was a bare element (48 call sites: heights, `px-*`, `w-*`, `flex-1`,
 * `bg-transparent border-none`, `focus-within:ring-0`, typographic classes).
 *
 * There is no wrapper to redirect `className` into, and so no `inputClassName` /
 * `file:*` split: both reach the one element. `inputClassName` is kept as an alias
 * of `className` for the few call sites that were written against the old wrapper
 * split, so they did not have to change.
 *
 * The focus ring is `focus-within:` rather than `focus:` on purpose — on an
 * `<input>` the two match the same moments, but call sites that suppress the ring
 * write `focus-within:ring-0`, and tailwind-merge only lets that win over a ring
 * declared with the same variant.
 *
 * React Aria's `Input` stamps `data-hovered` / `data-focused` / `data-disabled`;
 * nothing here needs them, but the ones React Aria's field components emitted
 * (`data-slot="input-wrapper"` …) are gone, along with the wrappers that carried them.
 */
export type InputProps = Omit<React.ComponentPropsWithoutRef<"input">, "size" | "color"> & {
  disabled?: boolean;
  /** Alias of `className`; see above. */
  inputClassName?: string;
};

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, inputClassName, disabled, required, ...props }, ref) => (
    <AriaInput
      ref={ref}
      disabled={disabled}
      required={required}
      // A required field announces itself even when the caller only drew a `*`
      // (audit M-7). An explicit `aria-required` from the caller still wins below.
      aria-required={required ? true : undefined}
      className={cn(INPUT_CHROME, className, inputClassName)}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
