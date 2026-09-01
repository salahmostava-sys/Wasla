import * as React from "react";
import { Drawer as HeroDrawer } from "@heroui/react";

import { cn } from "@shared/lib/utils";
import {
  BACKDROP_CLASS,
  ContentSlot,
  DESCRIPTION_SLOT_RESET,
  DescriptionSlot,
  type ModalRootProps,
  OverlayShell,
  TITLE_SLOT_RESET,
  TitleSlot,
} from "@shared/components/ui/modal-shell";

/**
 * HeroUI's Drawer under the `Sheet` API. One call site — the bulk-attendance panel —
 * which is why only the parts it uses are here.
 *
 * A drawer is the same overlay machinery as a modal in HeroUI (`DrawerContent`,
 * `DrawerHeader` and `DrawerBody` are literally re-exports of the Modal ones), so this
 * shares `modal-shell.tsx` with the two dialogs and differs only in the root: HeroUI's
 * `Drawer` slides in from an edge instead of centring.
 *
 * `side` stays declared on `SheetContent`, where the call site puts it, and is lifted to
 * the root as HeroUI's `placement` — HeroUI wants it there. That is the same lift the
 * popover and tooltip adapters do, for the same reason.
 *
 * The old implementation animated the panel in with hand-written
 * `data-[state=open]:slide-in-from-left` classes and a `w-3/4 sm:max-w-sm` width.
 * HeroUI owns both now: the slide comes from its motion variants, and the width from
 * `size` plus whatever the call site passes.
 */

type Side = "top" | "right" | "bottom" | "left";

export interface SheetProps extends ModalRootProps {
  hideCloseButton?: boolean;
}

export interface SheetContentProps extends React.ComponentPropsWithoutRef<"div"> {
  side?: Side;
}

export interface SheetTriggerProps {
  /** Accepted and ignored — the child is always cloned rather than wrapped. */
  asChild?: boolean;
  children: React.ReactElement;
}

/** Marker: `Sheet` pulls this out of its children and renders it outside the drawer. */
const SheetTrigger = (_props: SheetTriggerProps) => null;
SheetTrigger.displayName = "SheetTrigger";

const SheetContent = React.forwardRef<HTMLDivElement, SheetContentProps>(
  ({ className, side: _side, ...props }, ref) => (
    <ContentSlot ref={ref} className={cn("gap-4 border bg-background p-6 text-foreground", className)} {...props} />
  ),
);
SheetContent.displayName = "SheetContent";

/** Lifts `side` off the content child, where the call site declares it. */
const readSide = (children: React.ReactNode): Side => {
  let side: Side = "right";

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<SheetContentProps>(child) || child.type !== SheetContent) return;
    side = child.props.side ?? side;
  });

  return side;
};

const Sheet = ({ children, hideCloseButton, ...rootProps }: SheetProps) => (
  <OverlayShell
    {...rootProps}
    triggerType={SheetTrigger}
    renderOverlay={({ isOpen, setOpen, content }) => (
      <HeroDrawer
        isOpen={isOpen}
        onOpenChange={setOpen}
        placement={readSide(children)}
        size="md"
        disableAnimation={import.meta.env.MODE === "test"}
        hideCloseButton={hideCloseButton}
        classNames={{ backdrop: BACKDROP_CLASS }}
      >
        {content}
      </HeroDrawer>
    )}
  >
    {children}
  </OverlayShell>
);

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-2 text-center sm:text-start", className)} {...props} />
);
SheetHeader.displayName = "SheetHeader";

const SheetFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
SheetFooter.displayName = "SheetFooter";

const SheetTitle = React.forwardRef<HTMLHeadingElement, React.ComponentPropsWithoutRef<"h2">>(
  ({ className, ...props }, ref) => (
    <TitleSlot
      ref={ref}
      as="h2"
      className={cn(TITLE_SLOT_RESET, "text-lg font-semibold text-foreground", className)}
      {...props}
    />
  ),
);
SheetTitle.displayName = "SheetTitle";

const SheetDescription = React.forwardRef<HTMLParagraphElement, React.ComponentPropsWithoutRef<"p">>(
  ({ className, ...props }, ref) => (
    <DescriptionSlot
      ref={ref}
      as="p"
      className={cn(DESCRIPTION_SLOT_RESET, "text-sm text-muted-foreground", className)}
      {...props}
    />
  ),
);
SheetDescription.displayName = "SheetDescription";

export { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription };
