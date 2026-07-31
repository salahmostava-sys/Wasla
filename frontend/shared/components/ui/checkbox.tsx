import * as React from "react";
import { Checkbox as HeroCheckbox, type CheckboxProps as HeroCheckboxProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Checkbox, keeping the `checked` / `onCheckedChange` prop names the app's
 * call sites use. HeroUI spells the same things `isSelected` / `onValueChange`, and
 * `checked="indeterminate"` becomes its `isIndeterminate` flag.
 *
 * ── Labelling ────────────────────────────────────────────────────────────────
 * HeroUI's checkbox owns its label: pass the text as children and it renders the
 * `<label>` root, the real `<input>` and the label span, wired together.
 *
 * That is not interchangeable with the pattern this app used before the migration
 * (`<Label htmlFor="x">` beside `<Checkbox id="x">`), and the difference is not
 * cosmetic — HeroUI merges unknown props like `id` onto the **base** element, not
 * the input, so `htmlFor` would point at a `<label>` and associate nothing. On top
 * of that HeroUI always emits an `aria-label` on the input (a single space when it
 * has no children), which suppresses any external label as the accessible name. A
 * checkbox with no name and no working label is worse than a restyled one, so the
 * call sites were converted to pass their label as children instead. See
 * docs/UI_STANDARDS.md §3.
 *
 * ── Styling ──────────────────────────────────────────────────────────────────
 * The app's checkbox is round with a 1px primary outline where HeroUI's is a
 * rounded square with a 2px neutral one. The outline lives on the wrapper's
 * `before:` pseudo-element and the fill on its `after:`, so the radius has to be
 * set on the wrapper and both pseudo-elements or the box and its ring disagree at
 * the corners.
 *
 * Three HeroUI defaults are switched off because they move the surrounding layout:
 *
 *  - `me-2` on the wrapper and `ms-2` on the label, which space the box from
 *    HeroUI's label. Every call site sets its own `gap-*` on the base, so these
 *    read as a doubled gap.
 *  - `p-2 -m-2` on the base, HeroUI's way of widening the hit area. Dropping it
 *    keeps `className` meaning what it meant before: the class list lands on the
 *    base, which — with no padding — is exactly the size of the box when there is
 *    no label. Left in place, `h-5 w-5` would have squashed a 36px-tall element.
 */
export type CheckboxProps = Omit<
  HeroCheckboxProps,
  // HeroUI's own spellings, replaced below by the app's.
  | "isSelected"
  | "defaultSelected"
  | "onValueChange"
  | "isIndeterminate"
  | "isDisabled"
  | "isRequired"
  // HeroUI also inherits the native input props. `checked`/`defaultChecked` have to
  // go or they intersect with the app's versions — and the intersection of
  // `boolean` with `boolean | "indeterminate"` is just `boolean`, which would
  // silently reject the call sites that pass "indeterminate".
  | "checked"
  | "defaultChecked"
  | "onChange"
> & {
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  required?: boolean;
};

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, classNames, checked, defaultChecked, onCheckedChange, disabled, required, ...props }, ref) => (
    <HeroCheckbox
      ref={ref}
      color="primary"
      isSelected={checked === "indeterminate" ? false : checked}
      isIndeterminate={checked === "indeterminate"}
      defaultSelected={defaultChecked}
      onValueChange={onCheckedChange}
      isDisabled={disabled}
      isRequired={required}
      classNames={{
        ...classNames,
        // `peer` is kept so `Label`'s `peer-disabled:` classes still have a peer to
        // match, and `m-0 p-0` removes the hit-area padding described above.
        base: cn("peer m-0 p-0", className, classNames?.base),
        wrapper: cn(
          "me-0 rounded-full before:rounded-full after:rounded-full",
          "before:border before:border-primary",
          classNames?.wrapper,
        ),
        label: cn("ms-0", classNames?.label),
      }}
      {...props}
    />
  ),
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
