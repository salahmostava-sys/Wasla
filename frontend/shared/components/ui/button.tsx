import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET } from "@shared/components/ui/touch-target";

/**
 * The app's Button — a plain `<button>` with this file's own classes, under the
 * `variant` / `size` API its 86 call sites already use.
 *
 * Unlike the other adapters this does not wrap a React Aria Components element:
 * a button has no collection, overlay or composite-widget behavior for a library to
 * add. What it needs — keyboard activation, `disabled`, focus, form `type` — the
 * native element provides, and call sites keep receiving a real DOM `MouseEvent` in
 * `onClick` (several call `stopPropagation()` on it). React Aria's press model would
 * only change what `onClick` means. Hover, pressed and focus-visible styling come
 * from plain CSS variants; the 1px press nudge is the global `button:active` rule in
 * index.css.
 *
 * `type` defaults to `"button"` (not the `"submit"` a bare `<button>` has): both
 * `<form>` elements in the app give their submit button an explicit `type="submit"`.
 *
 * `as` is the polymorphic escape hatch that replaced Radix's `asChild` — its one
 * caller renders the button as a router `Link` (app/pages/NotFound.tsx).
 *
 * `data-ds-control="button"` opts the element out of the global native
 * `:focus-visible` fallback in index.css, so the ring below is the only one.
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap select-none box-border",
    "min-w-0 rounded-lg text-sm font-semibold leading-none transition-colors",
    "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    TOUCH_TARGET,
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:opacity-90",
        destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
        secondary: "bg-secondary text-secondary-foreground hover:opacity-90",
        // A white button with a light hairline — a button is identified by its label,
        // so it does not need the 3:1 edge an empty input does.
        outline:
          "border border-border bg-card text-foreground shadow-card hover:bg-muted hover:border-[var(--ds-border-strong)]",
        ghost: "bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "bg-transparent text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[42px] px-[18px] py-2",
        sm: "h-8 px-3",
        lg: "h-11 px-6",
        icon: "h-[42px] w-[42px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonOwnProps = VariantProps<typeof buttonVariants> & { disabled?: boolean; className?: string };

/**
 * `as` is generic so the props of the element being rendered are checked too —
 * `<Button as={Link} to="/">` needs `Link`'s `to`. `color` is dropped because DOM
 * prop types still carry the legacy HTML `color` attribute as `string`.
 */
export type ButtonProps<T extends React.ElementType = "button"> = ButtonOwnProps & { as?: T } & Omit<
    React.ComponentPropsWithoutRef<T>,
    keyof ButtonOwnProps | "as" | "color"
  >;

const ButtonBase = React.forwardRef<HTMLElement, ButtonProps<React.ElementType>>(
  ({ as, className, variant, size, disabled, ...props }, ref) => {
    const Comp: React.ElementType = as ?? "button";
    const isNativeButton = Comp === "button";

    return (
      <Comp
        ref={ref}
        data-ds-control="button"
        {...(isNativeButton ? { type: "button", disabled } : { "aria-disabled": disabled || undefined })}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
ButtonBase.displayName = "Button";

/**
 * `React.forwardRef` cannot itself be generic, so the generic is reattached here.
 * The runtime component is unchanged — this only widens what TypeScript accepts
 * for `as`.
 */
const Button = ButtonBase as <T extends React.ElementType = "button">(
  props: ButtonProps<T> & { ref?: React.Ref<Element> },
) => React.ReactElement | null;

export { Button, buttonVariants };
