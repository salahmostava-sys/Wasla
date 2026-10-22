import * as React from "react";
import {
  Radio as HeroRadio,
  RadioGroup as HeroRadioGroup,
  type RadioGroupProps as HeroRadioGroupProps,
  type RadioProps as HeroRadioProps,
} from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's RadioGroup and Radio under the `RadioGroup / RadioGroupItem` API.
 *
 * `value` and `onValueChange` are HeroUI's own prop names, so the group is nearly a
 * pass-through. Two things needed care:
 *
 *  - **Where `className` lands on the group.** HeroUI puts the radios in a `wrapper`
 *    slot inside the base, so the caller's layout classes have to go there. One call
 *    site passes `grid gap-2 md:grid-cols-3` to lay its options out in columns; on the
 *    base that would style an empty box around a still-vertical list.
 *  - **Labelling.** As with the checkbox, HeroUI's Radio owns its `<label>` and merges
 *    unknown props like `id` onto that label rather than onto the input — so the
 *    `<Label htmlFor>` pattern the call sites used would associate nothing. They pass
 *    their label as children instead, which is HeroUI's own shape. See
 *    docs/UI_STANDARDS.md §3.
 *
 * `size="sm"` gives HeroUI's 16px circle, which is the size the app's radio already
 * was; HeroUI's default `md` is 20px. `p-0 m-0` drops the hit-area padding HeroUI adds,
 * for the same reason as in `checkbox.tsx` — it keeps `className` sizing the control
 * rather than a box 8px larger on every side.
 */
export type RadioGroupProps = Omit<HeroRadioGroupProps, "classNames">;

const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(({ className, ...props }, ref) => (
  <HeroRadioGroup ref={ref} classNames={{ wrapper: cn("grid gap-2", className) }} {...props} />
));
RadioGroup.displayName = "RadioGroup";

export type RadioGroupItemProps = Omit<HeroRadioProps, "size"> & {
  disabled?: boolean;
};

const RadioGroupItem = React.forwardRef<HTMLInputElement, RadioGroupItemProps>(
  ({ className, classNames, disabled, ...props }, ref) => (
    <HeroRadio
      ref={ref}
      color="primary"
      size="sm"
      isDisabled={disabled}
      classNames={{
        ...classNames,
        base: cn("m-0 p-0", className, classNames?.base),
        // 1px outline in the app's primary, against HeroUI's 2px neutral.
        wrapper: cn("border border-primary group-data-[selected=true]:border-primary", classNames?.wrapper),
        // HeroUI reserves `ml-1` for its own label spacing; the call sites space the
        // label from the control with the parent's `gap-*` instead.
        // ui-audit-ignore-next-line physical-direction -- cancels HeroUI's own physical ml-1
        labelWrapper: cn("ms-0 ml-0", classNames?.labelWrapper),
      }}
      {...props}
    />
  ),
);
RadioGroupItem.displayName = "RadioGroupItem";

export { RadioGroup, RadioGroupItem };
