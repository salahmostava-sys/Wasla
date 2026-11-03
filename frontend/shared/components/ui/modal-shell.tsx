import * as React from "react";
import {
  Dialog as AriaDialog,
  Heading as AriaHeading,
  Modal as AriaModal,
  ModalOverlay as AriaModalOverlay,
  useLocale,
} from "react-aria-components";
import { X } from "lucide-react";

import { cn } from "@shared/lib/utils";

/**
 * Internal plumbing shared by `dialog.tsx`, `alert-dialog.tsx` and `sheet.tsx`.
 *
 * All three are React Aria `ModalOverlay` > `Modal` > `Dialog` stacks with the same
 * problems to solve — reconciling controlled and uncontrolled open state, giving
 * `*Trigger` something to do (the marker components render nothing), and wiring the
 * title and description to the dialog's accessible name. Only dismissal rules and
 * geometry differ, so that is all the three files are left holding. Nothing here is
 * exported to the app: the public surface stays `Dialog*`, `AlertDialog*` and `Sheet*`.
 */

type ModalCloseContextValue = { setOpen: (open: boolean) => void };

const ModalCloseContext = React.createContext<ModalCloseContextValue | null>(null);

/** Lets `DialogClose` and `AlertDialogAction`/`Cancel` close the modal they sit in. */
export const useModalClose = () => React.useContext(ModalCloseContext);

/** Per-modal options that `ContentSlot` needs but cannot receive as props. */
const ModalOptionsContext = React.createContext<{ hideCloseButton: boolean }>({ hideCloseButton: false });

/** Lets the description register itself so the dialog only points at it when it exists. */
const DescriptionContext = React.createContext<{ id: string; register: (present: boolean) => void } | null>(null);

export interface ModalRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}

export type ClickableElement = React.ReactElement<{ onClick?: React.MouseEventHandler<HTMLElement> }>;

/**
 * Splits a trigger element out from everything that belongs inside the modal.
 *
 * The return type is annotated rather than inferred: control-flow analysis cannot see
 * that the `Children.forEach` callback runs, so it narrows `trigger` back to `null` at
 * the return and the inferred property type would be `null` rather than the union.
 */
export const splitTrigger = (
  children: React.ReactNode,
  triggerType: React.ElementType,
): { trigger: ClickableElement | null; content: React.ReactNode[] } => {
  let trigger: ClickableElement | null = null;
  const content: React.ReactNode[] = [];

  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === triggerType) {
      trigger = (child.props as { children: ClickableElement }).children;
      return;
    }
    content.push(child);
  });

  return { trigger, content };
};

// `secondary` is the app's dark navy in both themes; black is ink only (DESIGN.md §8).
const BACKDROP_CLASS = "bg-secondary/40 backdrop-blur-sm";

// Exit animations make React Aria keep the overlay mounted until `animationend`, which
// jsdom never fires. Production keeps the transitions; tests unmount immediately.
const animate = import.meta.env.MODE !== "test";

const FADE = animate
  ? "data-[entering]:animate-in data-[entering]:fade-in-0 data-[exiting]:animate-out data-[exiting]:fade-out-0"
  : "";

export interface OverlayShellProps extends ModalRootProps {
  /** The marker component whose child becomes the trigger. */
  triggerType: React.ElementType;
  /** Whether clicking the backdrop closes the overlay. False for alert dialogs. */
  isDismissable: boolean;
  hideCloseButton?: boolean;
  /** Layout of the overlay's flex container: centred for dialogs, an edge for the sheet. */
  overlayClassName: string;
}

/** Open state (controlled or not), the cloned trigger, the close context and the overlay. */
export const OverlayShell = ({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
  triggerType,
  isDismissable,
  hideCloseButton = false,
  overlayClassName,
}: OverlayShellProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const { trigger, content } = splitTrigger(children, triggerType);
  const value = React.useMemo<ModalCloseContextValue>(() => ({ setOpen }), [setOpen]);
  const options = React.useMemo(() => ({ hideCloseButton }), [hideCloseButton]);

  return (
    <ModalCloseContext.Provider value={value}>
      <ModalOptionsContext.Provider value={options}>
        {trigger &&
          React.cloneElement(trigger, {
            onClick: (event: React.MouseEvent<HTMLElement>) => {
              trigger.props.onClick?.(event);
              if (!event.defaultPrevented) setOpen(true);
            },
          })}
        <AriaModalOverlay
          isOpen={isOpen}
          onOpenChange={setOpen}
          isDismissable={isDismissable}
          className={cn("fixed inset-0 z-50 flex", BACKDROP_CLASS, FADE, overlayClassName)}
        >
          <AriaModal className="contents">{content}</AriaModal>
        </AriaModalOverlay>
      </ModalOptionsContext.Provider>
    </ModalCloseContext.Provider>
  );
};

/**
 * Overlay layout for the two dialog kinds: viewport-centred with a gutter, and
 * scrollable when a panel is taller than the screen (the wrapper scrolls, the panel
 * does not clip).
 */
export const CENTERED_OVERLAY = "overflow-y-auto p-4";

/** Auto margins centre the panel while letting a tall one start at the top and scroll. */
export const CENTERED_PANEL = "m-auto w-full max-w-lg gap-4";

/**
 * The dialog panel. `className` lands here, so the `max-w-3xl`, `max-h-[90vh]` and
 * `overflow-y-auto` that call sites pass size the actual panel.
 */
export const ContentSlot = React.forwardRef<
  HTMLDivElement,
  Omit<React.ComponentPropsWithoutRef<"div">, "role">
>(({ className, children, ...props }, forwardedRef) => {
    const { hideCloseButton } = React.useContext(ModalOptionsContext);
    const modal = useModalClose();
    const { locale } = useLocale();
    const descriptionId = React.useId();
    const [hasDescription, setHasDescription] = React.useState(false);
    const description = React.useMemo(
      () => ({ id: descriptionId, register: setHasDescription }),
      [descriptionId],
    );

    // React Aria's Dialog forwards only a fixed set of DOM props, so `aria-busy` and
    // `data-*` (which call sites put on the panel) are applied to the element directly.
    const innerRef = React.useRef<HTMLDivElement | null>(null);
    const ref = React.useCallback(
      (node: HTMLDivElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );
    const passthrough = Object.entries(props).filter(([key]) => key === "aria-busy" || key.startsWith("data-"));
    const passthroughKey = JSON.stringify(passthrough);
    React.useLayoutEffect(() => {
      const node = innerRef.current;
      if (!node) return;
      for (const [key, value] of JSON.parse(passthroughKey) as [string, unknown][]) {
        if (value === undefined || value === false) node.removeAttribute(key);
        else node.setAttribute(key, String(value));
      }
    }, [passthroughKey]);

    return (
      <DescriptionContext.Provider value={description}>
        <AriaDialog
          ref={ref}
          aria-describedby={hasDescription ? descriptionId : undefined}
          // ui-audit-ignore-next-line focus-outline-removed -- the modal dialog is a focus-scope container; focus lands on its first tabbable child, not the container
          className={cn("relative flex flex-col outline-none", animate && "data-[entering]:animate-in data-[entering]:zoom-in-95", className)}
          {...props}
        >
          {children}
          {!hideCloseButton && (
            <button
              type="button"
              aria-label={locale.startsWith("ar") ? "إغلاق" : "Close"}
              onClick={() => modal?.setOpen(false)}
              className="absolute end-2 top-2 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-primary/40 pointer-coarse:size-11"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </AriaDialog>
      </DescriptionContext.Provider>
    );
});
ContentSlot.displayName = "ContentSlot";

/**
 * The dialog's title: React Aria's `Heading slot="title"`, which is what the enclosing
 * `Dialog` points `aria-labelledby` at. Rendered as an `h2`.
 */
export const TitleSlot = React.forwardRef<HTMLHeadingElement, React.ComponentPropsWithoutRef<"h2">>(
  (props, ref) => <AriaHeading ref={ref} slot="title" level={2} {...props} />,
);
TitleSlot.displayName = "TitleSlot";

/** The dialog's description: any element, registered so the dialog can be `aria-describedby` it. */
export const DescriptionSlot = React.forwardRef<
  HTMLElement,
  React.HTMLAttributes<HTMLElement> & { as?: React.ElementType }
>(({ as: Tag = "p", ...props }, ref) => {
  const context = React.useContext(DescriptionContext);
  const register = context?.register;

  React.useEffect(() => {
    register?.(true);
    return () => register?.(false);
  }, [register]);

  return <Tag ref={ref} id={context?.id} {...props} />;
});
DescriptionSlot.displayName = "DescriptionSlot";

/** Kept so the three adapters read the same: the slots carry no default styling now. */
export const TITLE_SLOT_RESET = "";
export const DESCRIPTION_SLOT_RESET = "";
