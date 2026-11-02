import * as React from "react";
import {
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  type RadioProps as AriaRadioProps,
  type RadioGroupProps as AriaRadioGroupProps,
} from "react-aria-components";

import { cn } from "@shared/lib/utils";

/**
 * React Aria Components' RadioGroup and Radio under the `RadioGroup /
 * RadioGroupItem` API, keeping the app's `value` / `onValueChange` names
 * (React Aria spells the group's change handler `onChange`).
 *
 * `className` on `RadioGroup` lands on its own root element
 * directly — no slot redirection needed — and `className` on each
 * `RadioGroupItem` lands on its own outer `<label>`, which is why call sites
 * can put layout classes (`flex items-center gap-2`) straight on the item.
 *
 * Labelling: like `checkbox.tsx`, pass the option's label as children; React
 * Aria puts `id` on the real `<input>` (not the label), so an external
 * `<Label htmlFor>` pairing would also work, but every current call site
 * already uses children. See docs/UI_STANDARDS.md §3.
 *
 * Circle is 16px with a 1px primary border and a filled primary dot when
 * selected — the app's own size (React Aria's `size="sm"` matched it; this is no
 * longer inherited from anywhere).
 */
export type RadioGroupProps = Omit<AriaRadioGroupProps, "value" | "onChange" | "className"> & {
  value?: string | null;
  onValueChange?: (value: string) => void;
  className?: string;
};

const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(
  ({ className, value, onValueChange, ...props }, ref) => (
    <AriaRadioGroup
      ref={ref}
      value={value ?? null}
      onChange={onValueChange}
      className={cn("grid gap-2", className)}
      {...props}
    />
  ),
);
RadioGroup.displayName = "RadioGroup";

export type RadioGroupItemProps = Omit<AriaRadioProps, "className" | "isDisabled" | "children"> & {
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
};

const RadioGroupItem = React.forwardRef<HTMLLabelElement, RadioGroupItemProps>(
  ({ className, disabled, children, ...props }, ref) => (
    <AriaRadio
      ref={ref}
      isDisabled={disabled}
      className={cn(
        "group inline-flex items-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-primary transition-colors duration-150",
          "group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-ring",
        )}
      >
        <span className="size-2 rounded-full bg-primary scale-0 transition-transform duration-150 group-selected:scale-100" />
      </span>
      {children}
    </AriaRadio>
  ),
);
RadioGroupItem.displayName = "RadioGroupItem";

export { RadioGroup, RadioGroupItem };
