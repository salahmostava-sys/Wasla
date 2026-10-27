import * as React from "react";

/**
 * The second primitive with no React Aria counterpart (see `label.tsx` for the first).
 *
 * React Aria's nearest component is `Accordion`, and it is not a substitute: it is a
 * react-stately *collection* that renders its own trigger, indicator and item chrome
 * from `AccordionItem` children. The only caller is the sidebar's nav groups, whose
 * triggers are bespoke — a group icon, a truncating label, and a chevron that rotates
 * off the app's own open state. Rebuilding those inside an Accordion would mean
 * fighting its markup for no behavioural gain, so this is a plain WAI-ARIA disclosure
 * instead: a `<button aria-expanded aria-controls>` and a region that unmounts when
 * closed. No second component library involved — this is roughly what Radix's
 * Collapsible was, minus the height-animation CSS variable nothing here used.
 *
 * The API is the one the sidebar already calls: controlled `open` + `onOpenChange`,
 * with `defaultOpen` for the uncontrolled case.
 */

type CollapsibleContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  contentId: string;
  triggerId: string;
};

const CollapsibleContext = React.createContext<CollapsibleContextValue | null>(null);

const useCollapsible = (component: string) => {
  const context = React.useContext(CollapsibleContext);
  if (!context) throw new Error(`<${component}> must be rendered inside <Collapsible>`);
  return context;
};

export interface CollapsibleProps extends Omit<React.ComponentPropsWithoutRef<"div">, "onChange"> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const Collapsible = React.forwardRef<HTMLDivElement, CollapsibleProps>(
  ({ open, defaultOpen = false, onOpenChange, children, ...props }, ref) => {
    const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
    const isControlled = open !== undefined;
    const isOpen = isControlled ? open : uncontrolledOpen;

    const id = React.useId();
    const setOpen = React.useCallback(
      (next: boolean) => {
        if (!isControlled) setUncontrolledOpen(next);
        onOpenChange?.(next);
      },
      [isControlled, onOpenChange],
    );

    const value = React.useMemo<CollapsibleContextValue>(
      () => ({ open: isOpen, setOpen, contentId: `${id}-content`, triggerId: `${id}-trigger` }),
      [isOpen, setOpen, id],
    );

    return (
      <CollapsibleContext.Provider value={value}>
        <div ref={ref} data-state={isOpen ? "open" : "closed"} {...props}>
          {children}
        </div>
      </CollapsibleContext.Provider>
    );
  },
);
Collapsible.displayName = "Collapsible";

const CollapsibleTrigger = React.forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<"button">>(
  ({ onClick, ...props }, ref) => {
    const { open, setOpen, contentId, triggerId } = useCollapsible("CollapsibleTrigger");

    return (
      <button
        ref={ref}
        id={triggerId}
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        data-state={open ? "open" : "closed"}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) setOpen(!open);
        }}
        {...props}
      />
    );
  },
);
CollapsibleTrigger.displayName = "CollapsibleTrigger";

const CollapsibleContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>((props, ref) => {
  const { open, contentId, triggerId } = useCollapsible("CollapsibleContent");

  // Unmounted rather than hidden, which is what Radix did without `forceMount` too.
  // It matters here: the sidebar's collapsed groups hold nav links, and leaving them
  // in the tree would put them back in the tab order.
  if (!open) return null;

  return <div ref={ref} id={contentId} role="region" aria-labelledby={triggerId} data-state="open" {...props} />;
});
CollapsibleContent.displayName = "CollapsibleContent";

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
