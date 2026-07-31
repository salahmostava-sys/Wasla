import * as React from "react";
import { Input as HeroInput, type InputProps as HeroInputProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";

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
 * `focus-visible:ring-0`. Those go to `inputWrapper`. The typographic ones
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

/**
 * The app's field box, previously the `<input>`'s own class list.
 *
 * `min-h-0` is not cosmetic: HeroUI's size variant puts `min-h-10` on the wrapper,
 * which would silently floor the field at 40px and make the `h-7`, `h-8` and `h-9`
 * call sites — the compact table and toolbar inputs — all render at the same height.
 */
const FIELD_CHROME = [
  "h-[38px] min-h-0 w-full rounded-lg border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 py-2 shadow-none",
  "ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
  "data-[hover=true]:bg-[var(--ds-field-bg)] group-data-[focus=true]:bg-[var(--ds-field-bg)]",
  "group-data-[focus=true]:border-[var(--ds-field-border)]",
  "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50",
].join(" ");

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
      variant="bordered"
      radius="md"
      isDisabled={disabled}
      value={asText(value)}
      defaultValue={asText(defaultValue)}
      classNames={{
        base: "contents",
        mainWrapper: "contents",
        inputWrapper: cn(FIELD_CHROME, className),
        innerWrapper: "h-full",
        input: cn("text-base placeholder:text-muted-foreground md:text-sm", inputClassName),
      }}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
