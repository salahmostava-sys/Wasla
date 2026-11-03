import * as React from "react";

import { cn } from "@shared/lib/utils";
import {
  ContentSlot,
  DESCRIPTION_SLOT_RESET,
  DescriptionSlot,
  type ModalRootProps,
  OverlayShell,
  TITLE_SLOT_RESET,
  TitleSlot,
} from "@shared/components/ui/modal-shell";

/**
 * A side drawer under the `Sheet` API. One call site — the bulk-attendance panel —
 * which is why only the parts it uses are here.
 *
 * It is the same React Aria modal stack as the dialogs (`modal-shell.tsx`); the only
 * difference is geometry, which `SheetContent` owns: `side` stays declared there, where
 * the call site puts it, and pins the panel to that edge of the overlay.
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

/**
 * Where the panel sits in the (flex-row) overlay. Physical margins, not logical ones:
 * `side="left"` has always meant the left edge of the screen, in Arabic too.
 */
const SIDE_CLASS: Record<Side, string> = {
  // ui-audit-ignore-next-line physical-direction -- side names the screen edge (see above), so the margin must stay physical
  right: "ml-auto h-full w-full max-w-md",
  // ui-audit-ignore-next-line physical-direction -- side names the screen edge (see above), so the margin must stay physical
  left: "mr-auto h-full w-full max-w-md",
  top: "mb-auto w-full self-start",
  bottom: "mt-auto w-full self-end",
};

const SheetContent = React.forwardRef<HTMLDivElement, SheetContentProps>(
  ({ className, side = "right", ...props }, ref) => (
    <ContentSlot
      ref={ref}
      className={cn("gap-4 border bg-background p-6 text-foreground", SIDE_CLASS[side], className)}
      {...props}
    />
  ),
);
SheetContent.displayName = "SheetContent";

const Sheet = ({ hideCloseButton, ...rootProps }: SheetProps) => (
  <OverlayShell
    {...rootProps}
    triggerType={SheetTrigger}
    isDismissable
    hideCloseButton={hideCloseButton}
    overlayClassName=""
  />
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
