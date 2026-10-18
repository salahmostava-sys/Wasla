import * as React from "react";
import { Input as HeroInput, type InputProps as HeroInputProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";
import { FIELD_CHROME, NESTED_FIELD_CONTROL } from "@shared/components/ui/field-chrome";

/**
 * HeroUI's Input, kept to the shape the app's 48 call sites were written against:
 * a single control whose `className` styles the visible field.
 *
 * ── Why `base` and `mainWrapper` are `display: contents` ─────────────────────
 * This used to be one bare `<input>`, so `className` and the element that took part
 * in the parent's layout were the same thing. HeroUI nests four elements —
 * `base > mainWrapper > inputWrapper > innerWrapper > input` — and the visible field
 * box is `inputWrapper`, two levels in. Left alone, a call site's `flex-1`, `w-40` or
 * `h-9` would land on a box that no longer drives layout, and the field would size
 * itself from the outer `base` instead.
 *
 * `contents` removes those two outer boxes from layout entirely, which makes
 * `inputWrapper` the direct child of whatever container the call site put the input
 * in — exactly the position the bare `<input>` held. That is what lets `className`
 * keep meaning what it always meant, so no call site had to be rewritten for
 * geometry. (The label, description and error slots HeroUI would place inside `base`
 * are unused here; the app composes those in `base-input.tsx`.)
 *
 * ── Why `className` targets the wrapper and `inputClassName` exists ──────────
 * Of the classes call sites actually pass, nearly all describe the field box —
 * heights, `px-*`, `pr-9`, `w-*`, `flex-1`, `bg-transparent border-none`,
 * `focus-within:ring-0`. Those go to `inputWrapper`. The typographic ones
 * (`text-xs`, `font-mono`, `text-center`) work from there too, since they inherit
 * down to the input.
 *
 * `file:*` is the exception: it compiles to a `::file-selector-button` selector,
 * which only means something on the `<input>` itself. The two file-picker call sites
 * pass their `file:*` classes through `inputClassName` for that reason.
 *
 * ── Chrome ───────────────────────────────────────────────────────────────────
 * HeroUI's own field chrome is switched off (`variant="bordered"` then neutralised)
 * because the app's field surface is a design token — `--ds-field-bg` /
 * `--ds-field-border` — shared with buttons and selects, not something HeroUI can
 * derive. The focus ring moves from the input to the wrapper as `focus-within:`,
 * since the wrapper is now the element being outlined.
 */

export type InputProps = Omit<
  HeroInputProps,
  // `color` and `size` go because this adapter paints the whole field from design
  // tokens, so HeroUI's colour and size variants have nothing left to affect — and
  // both names collide with DOM attributes of the same name (`color?: string`,
  // `size?: number`) that `React.ComponentProps<"input">` carries, which is what
  // `base-input.tsx` forwards. No call site uses either DOM attribute.
  "isDisabled" | "isReadOnly" | "isRequired" | "classNames" | "color" | "size" | "value" | "defaultValue"
> & {
  disabled?: boolean;
  /**
   * HeroUI narrows these to `string`, but `React.ComponentProps<"input">` — what the
   * call sites were written against — allows a number, and a dozen of them bind one
   * (amounts, counts, day numbers). The number is stringified below rather than
   * forwarded, because react-aria treats the controlled value as a string.
   */
  value?: string | number;
  defaultValue?: string | number;
  /** Classes for the `<input>` element itself, for the rare cases that need it (`file:*`). */
  inputClassName?: string;
};

/** `undefined` must stay `undefined` — it is what marks the input as uncontrolled. */
const asText = (value: string | number | undefined) => (typeof value === "number" ? String(value) : value);

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, inputClassName, type, disabled, value, defaultValue, ...props }, ref) => (
    <HeroInput
      ref={ref}
      type={type}
      // A required field announces itself even when the caller only drew a `*`
      // (audit M-7). An explicit `aria-required` from the caller still wins below.
      aria-required={props.required ? true : undefined}
      variant="bordered"
      radius="md"
      isDisabled={disabled}
      value={asText(value)}
      defaultValue={asText(defaultValue)}
      classNames={{
        base: "contents",
        mainWrapper: "contents",
        // Legacy search fields place an absolutely-positioned icon before the
        // control. HeroUI makes this wrapper `relative`, which puts its opaque
        // surface above that earlier positioned sibling. Keeping the field box
        // non-positioned restores the old, correct paint order without requiring
        // every search screen to add its own z-index workaround.
        inputWrapper: cn("!static group-data-[focus=true]:border-1", FIELD_CHROME, className),
        innerWrapper: "h-full",
        // The wrapper owns the field chrome. Pin the nested native input to a
        // transparent, borderless surface so a broad application stylesheet can
        // never paint a second field on top of it again.
        input: cn(
          NESTED_FIELD_CONTROL,
          "text-base placeholder:text-[hsl(var(--placeholder-foreground))] md:text-sm",
          inputClassName,
        ),
      }}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
