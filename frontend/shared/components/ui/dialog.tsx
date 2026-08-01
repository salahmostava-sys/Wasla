import * as React from "react";

import { cn } from "@shared/lib/utils";
import {
  ContentSlot,
  DESCRIPTION_SLOT_RESET,
  DescriptionSlot,
  ModalShell,
  type ModalRootProps,
  TITLE_SLOT_RESET,
  TitleSlot,
  useModalClose,
} from "@shared/components/ui/modal-shell";

/**
 * HeroUI's Modal under the `Dialog / DialogContent / DialogHeader / DialogTitle /
 * DialogDescription / DialogFooter` API — 33 call sites, so the names and the
 * `open` + `onOpenChange` pair stay exactly as they were. The open-state handling,
 * trigger cloning and slot retyping live in `modal-shell.tsx`, shared with
 * `alert-dialog.tsx`; what follows is the styling and the dismissal rules.
 *
 * `DialogTitle` and `DialogDescription` render HeroUI's header and body slots — see
 * modal-shell.tsx for why that is what keeps the dialog's accessible name and
 * description attached to the right elements.
 *
 * Two geometry overrides are worth naming, because each was a behaviour change rather
 * than a matter of taste:
 *
 *  - `my-0 sm:my-0`, against HeroUI's `sm:my-16`. Combined with the `max-h-[90vh]` most
 *    call sites pass, 4rem of vertical margin pushes the panel past the viewport — and
 *    the wrapper scrolls horizontally only, so the top and bottom of tall dialogs would
 *    be cut off with no way to reach them. The `sm:` twin is required, not decorative:
 *    tailwind-merge only drops a class that conflicts at the *same* breakpoint, so a
 *    bare `my-0` leaves `sm:my-16` in place and it wins above 640px — which is every
 *    desktop. This was measured in the browser, not assumed.
 *  - `overflow-y-visible`, against the `overflow-y-hidden` that HeroUI's default
 *    `scrollBehavior="normal"` applies. Call sites that scroll pass their own
 *    `overflow-y-auto`; the ones that do not never had a clipping rule, and gaining one
 *    would silently truncate their content.
 *
 * The close button is now HeroUI's. It sits at `top-1 end-1` — a logical property, so
 * unlike the `right-4` the previous implementation hard-coded, it moves to the correct
 * corner in Arabic.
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

const Dialog = (props: DialogProps) => <ModalShell {...props} triggerType={DialogTrigger} isDismissable />;

const DialogContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => (
    <ContentSlot
      ref={ref}
      className={cn(
        "my-0 w-full max-w-lg gap-4 overflow-y-visible rounded-lg border bg-background p-6 text-foreground sm:my-0",
        className,
      )}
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
      as="h2"
      className={cn(TITLE_SLOT_RESET, "text-lg font-semibold leading-none tracking-tight", className)}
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
