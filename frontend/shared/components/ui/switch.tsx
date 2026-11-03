import * as React from "react";
import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from "react-aria-components";

import { cn } from "@shared/lib/utils";

/**
 * React Aria Components' Switch, keeping the `checked` / `onCheckedChange` prop
 * names the app's call sites use (React Aria spells them `isSelected` /
 * `onChange`).
 *
 * React Aria Components ships unstyled: this file owns every
 * pixel. The track/thumb geometry below is this app's own default — 44×24 with
 * a 16×16 thumb, the size the product used before any third-party kit set its
 * own `md` default — not inherited from a library. `data-selected` /
 * `data-disabled` / etc. are React Aria's state attributes; the Tailwind
 * variants that key off them (`selected:`, `disabled:`, `focus-visible:`, …)
 * come from `tailwindcss-react-aria-components` registered in
 * tailwind.config.js, which also makes plain `hover:`/`focus-visible:` work on
 * this element even though it's a `<label>`, not a native control.
 *
 * `color` maps to which semantic token paints the track when selected —
 * `primary` is the default; pass `success` for the one call site (the
 * dense-table fuel-chip switch) that needs it. A call site that needs a
 * different physical size than the 44×24 default (again, only that one dense
 * table cell) overrides `classNames.track` / `classNames.thumb` — see
 * MotorcycleInventoryRow.tsx for the exact recipe (inline padding + thumb
 * width must stay self-consistent or the thumb either clips the track or
 * doesn't reach the far edge when selected).
 */
export type SwitchColor = "primary" | "success" | "warning" | "danger" | "info";

const TRACK_COLOR: Record<SwitchColor, string> = {
  primary: "group-selected:bg-primary",
  success: "group-selected:bg-success",
  warning: "group-selected:bg-warning",
  danger: "group-selected:bg-destructive",
  info: "group-selected:bg-info",
};

export type SwitchProps = Omit<AriaSwitchProps, "children" | "className" | "isSelected" | "defaultSelected" | "onChange" | "isDisabled"> & {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  color?: SwitchColor;
  className?: string;
  classNames?: { track?: string; thumb?: string };
};

const Switch = React.forwardRef<HTMLLabelElement, SwitchProps>(
  (
    { className, classNames, checked, defaultChecked, onCheckedChange, disabled, color = "primary", ...props },
    ref,
  ) => (
    <AriaSwitch
      ref={ref}
      isSelected={checked}
      defaultSelected={defaultChecked}
      onChange={onCheckedChange}
      isDisabled={disabled}
      className={cn(
        "group peer inline-flex min-h-11 min-w-11 items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center rounded-full px-1 bg-border transition-colors duration-150",
          "group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-ring",
          "w-11 h-6",
          TRACK_COLOR[color],
          classNames?.track,
        )}
      >
        <span
          className={cn(
            "pointer-events-none rounded-full bg-white shadow-sm transition-transform duration-150",
            "w-4 h-4 group-selected:translate-x-[calc(var(--dir-sign)*1.25rem)]",
            classNames?.thumb,
          )}
        />
      </span>
    </AriaSwitch>
  ),
);
Switch.displayName = "Switch";

export { Switch };
