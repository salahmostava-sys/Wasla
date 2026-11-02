import * as React from "react";
import { Checkbox as AriaCheckbox, type CheckboxProps as AriaCheckboxProps } from "react-aria-components";
import { Check, Minus } from "lucide-react";

import { cn } from "@shared/lib/utils";

/**
 * React Aria Components' Checkbox, keeping the `checked` / `onCheckedChange`
 * prop names the app's call sites use (React Aria spells them `isSelected` /
 * `onChange`, and `checked="indeterminate"` maps to its `isIndeterminate`
 * flag).
 *
 * ── Labelling ────────────────────────────────────────────────────────────────
 * This owns its label: pass the text as children and
 * it renders the `<label>` root, the real `<input>` and the label span, wired
 * together — see docs/UI_STANDARDS.md §3 for why call sites pass children
 * rather than pairing `<Label htmlFor>` externally. Unlike a wrapped field, React Aria
 * puts `id` on the real `<input>` (not the outer label), so an external
 * `<Label htmlFor>` pairing works correctly too, for the handful of call
 * sites that use `id` with no children instead.
 *
 * ── Styling ──────────────────────────────────────────────────────────────────
 * Round, 20px, 1px primary border; filled primary with a white check/dash
 * glyph when selected or indeterminate — this app's own look, not a library
 * default. `peer` is kept on the root so `Label`'s `peer-disabled:` classes
 * still have a peer to match.
 */
export type CheckboxProps = Omit<
  AriaCheckboxProps,
  "checked" | "defaultChecked" | "onChange" | "isSelected" | "defaultSelected" | "isIndeterminate" | "isDisabled" | "isRequired" | "className" | "children"
> & {
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  classNames?: { box?: string; label?: string };
  children?: React.ReactNode;
};

const Checkbox = React.forwardRef<HTMLLabelElement, CheckboxProps>(
  (
    { className, classNames, checked, defaultChecked, onCheckedChange, disabled, required, children, ...props },
    ref,
  ) => (
    <AriaCheckbox
      ref={ref}
      isSelected={checked === "indeterminate" ? false : checked}
      isIndeterminate={checked === "indeterminate"}
      defaultSelected={defaultChecked}
      onChange={onCheckedChange}
      isDisabled={disabled}
      isRequired={required}
      className={cn(
        "peer group inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "relative inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-primary bg-background transition-colors duration-150",
          "group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-ring",
          "group-selected:bg-primary group-indeterminate:bg-primary",
          classNames?.box,
        )}
      >
        <Check className="size-3.5 text-primary-foreground opacity-0 group-selected:opacity-100 group-indeterminate:opacity-0" strokeWidth={3} aria-hidden />
        <Minus className="absolute size-3.5 text-primary-foreground opacity-0 group-indeterminate:opacity-100" strokeWidth={3} aria-hidden />
      </span>
      {children && <span className={cn("text-sm", classNames?.label)}>{children}</span>}
    </AriaCheckbox>
  ),
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
