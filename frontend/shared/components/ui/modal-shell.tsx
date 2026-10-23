import * as React from "react";
import {
  Modal as HeroModal,
  ModalBody as HeroModalBody,
  ModalContent as HeroModalContent,
  ModalHeader as HeroModalHeader,
} from "@heroui/react";

/**
 * Internal plumbing shared by `dialog.tsx` and `alert-dialog.tsx`.
 *
 * Both are HeroUI Modals with the same three problems to solve — reconciling
 * controlled and uncontrolled open state, giving `*Trigger` something to do when
 * HeroUI has no trigger component, and retyping HeroUI's slots for the elements they
 * actually render. Only their dismissal rules and styling differ, so that is all the
 * two files are left holding. Nothing here is exported to the app: the public surface
 * stays `Dialog*` and `AlertDialog*`.
 */

type ModalCloseContextValue = { setOpen: (open: boolean) => void };

const ModalCloseContext = React.createContext<ModalCloseContextValue | null>(null);

/** Lets `DialogClose` and `AlertDialogAction`/`Cancel` close the modal they sit in. */
export const useModalClose = () => React.useContext(ModalCloseContext);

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

/** The exact overlay the app used, in place of HeroUI's heavier `bg-overlay/30 backdrop-blur-md`. */
// `secondary` is the app's dark navy in both themes; black is ink only (DESIGN.md §8).
export const BACKDROP_CLASS = "bg-secondary/40 backdrop-blur-sm";

// HeroUI's motion loader schedules a state update after unmount under jsdom. Keep
// production transitions intact while making test teardown deterministic.
const disableAnimationInTests = import.meta.env.MODE === "test";

export interface OverlayShellProps extends ModalRootProps {
  /** The marker component whose child becomes the trigger. */
  triggerType: React.ElementType;
  /**
   * Renders the HeroUI overlay root. A callback rather than a fixed component because
   * the three adapters use two different roots — `Modal` for the dialogs, `Drawer` for
   * the sheet — with prop vocabularies that do not overlap (`placement` means "where on
   * screen" for one and "which edge to slide from" for the other).
   */
  renderOverlay: (args: {
    isOpen: boolean;
    setOpen: (open: boolean) => void;
    content: React.ReactNode[];
  }) => React.ReactNode;
}

/** Open state (controlled or not), the cloned trigger, and the close context. */
export const OverlayShell = ({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
  triggerType,
  renderOverlay,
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

  return (
    <ModalCloseContext.Provider value={value}>
      {trigger &&
        React.cloneElement(trigger, {
          onClick: (event: React.MouseEvent<HTMLElement>) => {
            trigger.props.onClick?.(event);
            if (!event.defaultPrevented) setOpen(true);
          },
        })}
      {renderOverlay({ isOpen, setOpen, content })}
    </ModalCloseContext.Provider>
  );
};

export interface ModalShellProps extends ModalRootProps {
  triggerType: React.ElementType;
  /** Whether clicking the backdrop closes the modal. False for alert dialogs. */
  isDismissable: boolean;
  hideCloseButton?: boolean;
}

/**
 * The dialog flavour of the shell, on HeroUI's `Modal`. Two of its defaults are
 * overridden for both dialog kinds:
 *
 *  - `placement="center"`. HeroUI's default (`auto`) pins the panel to the bottom of
 *    the screen on mobile; every dialog in this app was viewport-centred.
 *  - `size="lg"`, matching the previous `max-w-lg` default. HeroUI's default is
 *    `max-w-md`, narrower than any dialog here.
 */
export const ModalShell = ({ triggerType, isDismissable, hideCloseButton, ...rootProps }: ModalShellProps) => (
  <OverlayShell
    {...rootProps}
    triggerType={triggerType}
    renderOverlay={({ isOpen, setOpen, content }) => (
      <HeroModal
        isOpen={isOpen}
        onOpenChange={setOpen}
        placement="center"
        size="lg"
        radius="md"
        backdrop="blur"
        disableAnimation={disableAnimationInTests}
        isDismissable={isDismissable}
        hideCloseButton={hideCloseButton}
        classNames={{ backdrop: BACKDROP_CLASS }}
      >
        {content}
      </HeroModal>
    )}
  />
);

/**
 * HeroUI builds these three with its own polymorphic `forwardRef`, whose public prop
 * type omits `ref` (and, for `ModalContent`, allows a render function this app never
 * uses). Each is retyped once as the element it actually renders here.
 *
 * `ModalHeader` and `ModalBody` are used for the *title* and *description* rather than
 * for a header and body region, and that is deliberate: HeroUI names the dialog from
 * whichever element registers as its header and describes it from whichever registers
 * as its body — it assigns their ids and points `aria-labelledby` /
 * `aria-describedby` at them. Radix took the name from the title and the description
 * from the description, so mapping them this way is what preserves both.
 */
export const ContentSlot = HeroModalContent as unknown as React.ForwardRefExoticComponent<
  React.ComponentPropsWithoutRef<"div"> & React.RefAttributes<HTMLDivElement>
>;

export const TitleSlot = HeroModalHeader as unknown as React.ForwardRefExoticComponent<
  React.ComponentPropsWithoutRef<"h2"> & { as?: React.ElementType } & React.RefAttributes<HTMLHeadingElement>
>;

export const DescriptionSlot = HeroModalBody as unknown as React.ForwardRefExoticComponent<
  React.ComponentPropsWithoutRef<"p"> & { as?: React.ElementType } & React.RefAttributes<HTMLParagraphElement>
>;

/**
 * Classes that undo HeroUI's header/body slot styling, leaving only the id wiring.
 * Their flex sizing has to go too (`flex-initial` on the header, `flex-1` on the body)
 * or the title would refuse to shrink and the description would stretch to fill the panel.
 */
export const TITLE_SLOT_RESET = "block flex-none p-0";
export const DESCRIPTION_SLOT_RESET = "block flex-none gap-0 p-0";
