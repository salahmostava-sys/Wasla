import * as React from "react";

import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET } from "@shared/components/ui/touch-target";

/**
 * The third primitive with no usable React Aria counterpart (see `label.tsx` and
 * `collapsible.tsx`), and the one where the reason is structural rather than cosmetic.
 *
 * React Aria's Tabs is a react-stately collection that renders the tab strip *and* the
 * panels as one unit: each `<Tab title="…">` holds its own panel content as children.
 * This app needs those two halves in different places:
 *
 *  - the tab strip is rendered by `ResponsiveTabBar`, a separate component that also
 *    swaps it for a `<Select>` below `md`, while the panels stay where the page puts
 *    them. A parent cannot reach into a child component's output to pair a trigger with
 *    a panel, so no amount of children-walking recovers the pairing;
 *  - pages interleave other markup between the strip and the panels — toolbars, month
 *    pickers, a scroll container — and some panels are permission-gated.
 *
 * Rebuilding all of that inside React Aria's shape would mean either duplicating every
 * panel (once for the desktop strip, once for the mobile select) or restructuring five
 * pages around the component instead of the layout. So this is the plain WAI-ARIA tabs
 * pattern: a context holding the selected value, `role="tablist"`, `role="tab"` buttons
 * wired with `aria-controls`, and `role="tabpanel"` regions that mount only when
 * selected. That is what Radix's Tabs was, and no second component library is involved.
 *
 * Keyboard support is part of the pattern, not an extra: arrow keys move between tabs,
 * Home/End jump to the ends, and only the selected tab is in the tab order — which is
 * what makes a tab strip one stop rather than N.
 */

type TabsContextValue = {
  value: string | undefined;
  setValue: (value: string) => void;
  baseId: string;
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

const useTabs = (component: string) => {
  const context = React.useContext(TabsContext);
  if (!context) throw new Error(`<${component}> must be rendered inside <Tabs>`);
  return context;
};

const triggerId = (baseId: string, value: string) => `${baseId}-trigger-${value}`;
const panelId = (baseId: string, value: string) => `${baseId}-panel-${value}`;

export interface TabsProps extends Omit<React.ComponentPropsWithoutRef<"div">, "onChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  ({ value, defaultValue, onValueChange, children, ...props }, ref) => {
    const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
    const isControlled = value !== undefined;
    const selected = isControlled ? value : uncontrolledValue;
    const baseId = React.useId();

    const setValue = React.useCallback(
      (next: string) => {
        if (!isControlled) setUncontrolledValue(next);
        onValueChange?.(next);
      },
      [isControlled, onValueChange],
    );

    const context = React.useMemo<TabsContextValue>(
      () => ({ value: selected, setValue, baseId }),
      [selected, setValue, baseId],
    );

    return (
      <TabsContext.Provider value={context}>
        <div ref={ref} {...props}>
          {children}
        </div>
      </TabsContext.Provider>
    );
  },
);
Tabs.displayName = "Tabs";

/** Moves focus and selection between the tabs in a list, wrapping at both ends. */
const focusSibling = (list: HTMLElement, current: EventTarget | null, step: number | "first" | "last") => {
  const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'));
  if (tabs.length === 0) return;

  const index = tabs.indexOf(current as HTMLElement);
  let next: HTMLElement;
  if (step === "first") next = tabs[0];
  else if (step === "last") next = tabs[tabs.length - 1];
  else next = tabs[(index + step + tabs.length) % tabs.length];

  next.focus();
  next.click();
};

const TabsList = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, onKeyDown, ...props }, ref) => (
    <div
      ref={ref}
      role="tablist"
      className={cn(
        "inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[var(--ds-surface-container)] p-1 text-muted-foreground",
        className,
      )}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;

        // The list is laid out horizontally, and the app runs right-to-left in Arabic —
        // so "next" follows the writing direction rather than a fixed arrow key.
        const forward = getComputedStyle(event.currentTarget).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
        const backward = forward === "ArrowRight" ? "ArrowLeft" : "ArrowRight";

        const step = { [forward]: 1, [backward]: -1 } as Record<string, number>;
        if (event.key in step) {
          event.preventDefault();
          focusSibling(event.currentTarget, event.target, step[event.key]);
        } else if (event.key === "Home") {
          event.preventDefault();
          focusSibling(event.currentTarget, event.target, "first");
        } else if (event.key === "End") {
          event.preventDefault();
          focusSibling(event.currentTarget, event.target, "last");
        }
      }}
      {...props}
    />
  ),
);
TabsList.displayName = "TabsList";

export interface TabsTriggerProps extends React.ComponentPropsWithoutRef<"button"> {
  value: string;
}

const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  ({ className, value, onClick, ...props }, ref) => {
    const { value: selected, setValue, baseId } = useTabs("TabsTrigger");
    const isSelected = selected === value;

    return (
      <button
        ref={ref}
        type="button"
        role="tab"
        id={triggerId(baseId, value)}
        aria-selected={isSelected}
        aria-controls={panelId(baseId, value)}
        // Only the selected tab is reachable by Tab; the arrow keys move within the list.
        tabIndex={isSelected ? 0 : -1}
        data-state={isSelected ? "active" : "inactive"}
        className={cn(
          TOUCH_TARGET,
          // The active pill is `--card` (white) on a `--ds-surface-container` track —
          // close enough in lightness that the 1px shadow alone didn't read reliably.
          // A border on the active state, not color, keeps the selection unmistakable
          // without reaching for an accent colour here.
          "relative inline-flex min-h-[30px] items-center justify-center whitespace-nowrap rounded-md border border-transparent px-3 py-1.5 text-sm font-semibold leading-none ring-offset-background transition-[color,background-color,border-color,box-shadow] duration-150 hover:text-foreground data-[state=active]:border-[var(--ds-border-strong)] data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(14,24,48,0.08)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
          className,
        )}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) setValue(value);
        }}
        {...props}
      />
    );
  },
);
TabsTrigger.displayName = "TabsTrigger";

export interface TabsContentProps extends React.ComponentPropsWithoutRef<"div"> {
  value: string;
}

const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(({ className, value, ...props }, ref) => {
  const { value: selected, baseId } = useTabs("TabsContent");

  // Unmounted rather than hidden, matching the previous behaviour: these panels hold
  // whole tables and their own queries, and keeping the inactive ones mounted would run
  // every tab's data fetching at once.
  if (selected !== value) return null;

  return (
    <div
      ref={ref}
      role="tabpanel"
      id={panelId(baseId, value)}
      aria-labelledby={triggerId(baseId, value)}
      tabIndex={0}
      data-state="active"
      className={cn(
        "mt-2 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
      {...props}
    />
  );
});
TabsContent.displayName = "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
