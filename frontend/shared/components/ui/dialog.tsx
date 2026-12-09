import * as React from "react";

import { cn } from "@shared/lib/utils";
import {
  CENTERED_OVERLAY,
  CENTERED_PANEL,
  ContentSlot,
  DESCRIPTION_SLOT_RESET,
  DescriptionSlot,
  OverlayShell,
  type ModalRootProps,
  TITLE_SLOT_RESET,
  TitleSlot,
  useModalClose,
} from "@shared/components/ui/modal-shell";

/**
 * React Aria Components' `ModalOverlay` / `Modal` / `Dialog` under the `Dialog /
 * DialogContent / DialogHeader / DialogTitle / DialogDescription / DialogFooter` API —
 * 33 call sites, so the names and the `open` + `onOpenChange` pair stay exactly as they
 * were. The open-state handling, trigger cloning and aria wiring live in
 * `modal-shell.tsx`, shared with `alert-dialog.tsx` and `sheet.tsx`; what follows is
 * the styling and the dismissal rules.
 *
 * `DialogTitle` is React Aria's `Heading slot="title"`, which names the dialog, and
 * `DialogDescription` registers itself so the dialog is described by it.
 *
 * The panel is centred with auto margins inside a scrolling overlay, so a dialog taller
 * than the viewport starts at the top and scrolls instead of being clipped. The close
 * button sits at `end-2` — a logical property, so it lands in the correct corner in Arabic.
 */

export type DialogProps = ModalRootProps;

export interface DialogTriggerProps {
  /** Accepted and ignored — the child is always cloned rather than wrapped. */
  asChild?: boolean;
  children: React.ReactElement;
}

/** Marker: `Dialog` pulls this out of its children and renders it outside the modal. */
const DialogTrigger = (_props: DialogTriggerProps) => null;
DialogTrigger.displayName = "DialogTrigger";

const Dialog = (props: DialogProps) => (
  <OverlayShell {...props} triggerType={DialogTrigger} isDismissable overlayClassName={CENTERED_OVERLAY} />
);

const DialogContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => (
    <ContentSlot
      ref={ref}
      className={cn(CENTERED_PANEL, "rounded-3xl border bg-background p-6 text-foreground shadow-float", className)}
      {...props}
    />
  ),
);
DialogContent.displayName = "DialogContent";

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-end", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<HTMLHeadingElement, React.ComponentPropsWithoutRef<"h2">>(
  ({ className, ...props }, ref) => (
    <TitleSlot
      ref={ref}
      className={cn(TITLE_SLOT_RESET,"text-lg font-semibold leading-none tracking-tight", className)}
      {...props}
    />
  ),
);
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef<HTMLParagraphElement, React.ComponentPropsWithoutRef<"p">>(
  ({ className, ...props }, ref) => (
    <DescriptionSlot
      ref={ref}
      as="p"
      className={cn(DESCRIPTION_SLOT_RESET, "text-sm text-muted-foreground", className)}
      {...props}
    />
  ),
);
DialogDescription.displayName = "DialogDescription";

/** Closes the dialog from inside it. Kept for API parity; no call site uses it today. */
const DialogClose = React.forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<"button">>(
  ({ onClick, ...props }, ref) => {
    const modal = useModalClose();

    return (
      <button
        ref={ref}
        type="button"
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) modal?.setOpen(false);
        }}
        {...props}
      />
    );
  },
);
DialogClose.displayName = "DialogClose";

export {
  Dialog,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
