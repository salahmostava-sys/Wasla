import * as React from "react";
import { Switch as HeroSwitch, type SwitchProps as HeroSwitchProps } from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Switch, keeping the `checked` / `onCheckedChange` prop names its three
 * call sites use.
 *
 * Unlike the checkbox, nothing here is restyled. HeroUI's `md` switch is 48×28 to
 * the previous 44×24, and its geometry is self-consistent — track padding, thumb
 * size and travel distance are derived together, so pinning the old width would
 * have pushed the thumb past the track edge. The track colours come from
 * `bg-default-200` and `group-data-[selected=true]:bg-primary`, both bridged to the
 * app's tokens in tailwind.heroui.js.
 *
 * The previous implementation carried hand-written `rtl:-translate-x-5` overrides to
 * make the thumb travel the right way in Arabic. HeroUI moves the thumb with the
 * logical `ms-*`, which already flips with direction, so those are gone.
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
  ({ className, checked, defaultChecked, onCheckedChange, disabled, ...props }, ref) => (
    <HeroSwitch
      ref={ref}
      color="primary"
      isSelected={checked}
      defaultSelected={defaultChecked}
      onValueChange={onCheckedChange}
      isDisabled={disabled}
      classNames={{ base: cn("peer", className) }}
      {...props}
    />
  ),
);
Switch.displayName = "Switch";

export { Switch };
