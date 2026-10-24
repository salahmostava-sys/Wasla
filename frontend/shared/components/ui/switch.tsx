import * as React from "react";
import { Switch as HeroSwitch, type SwitchProps as HeroSwitchProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Switch, keeping the `checked` / `onCheckedChange` prop names its call
 * sites use.
 *
 * Unlike the checkbox, nothing here is restyled by default. HeroUI's `md` switch is
 * 48×28 to the previous 44×24, and its geometry is self-consistent — track padding,
 * thumb size and travel distance are derived together, so pinning the old width
 * would have pushed the thumb past the track edge. The track colours come from
 * `bg-default-200` and `group-data-[selected=true]:bg-primary`, both bridged to the
 * app's tokens in tailwind.heroui.js.
 *
 * The previous implementation carried hand-written `rtl:-translate-x-5` overrides to
 * make the thumb travel the right way in Arabic. HeroUI moves the thumb with the
 * logical `ms-*`, which already flips with direction, so those are gone.
 *
 * A call site that needs a different size than the built-in `sm`/`md`/`lg` steps
 * (e.g. a dense table cell) passes its own `classNames.wrapper` / `classNames.thumb`.
 * Like `checkbox.tsx`, those are merged with `cn()` rather than handed to HeroUI
 * as-is — a bare `{...props}` spread after the adapter's own `classNames` would
 * replace the whole object outright and silently drop the `peer` class other
 * components rely on to match this control.
 */
export type SwitchProps = Omit<
  HeroSwitchProps,
  "isSelected" | "defaultSelected" | "onValueChange" | "isDisabled" | "isReadOnly"
> & {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
};

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, classNames, checked, defaultChecked, onCheckedChange, disabled, ...props }, ref) => (
    <HeroSwitch
      ref={ref}
      color="primary"
      isSelected={checked}
      defaultSelected={defaultChecked}
      onValueChange={onCheckedChange}
      isDisabled={disabled}
      classNames={{ ...classNames, base: cn("peer", className, classNames?.base) }}
      {...props}
    />
  ),
);
Switch.displayName = "Switch";

export { Switch };
