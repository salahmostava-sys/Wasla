import * as React from "react";

import { cn } from "@shared/lib/utils";
import { Button, type ButtonProps } from "@shared/components/ui/button";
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
 * The confirmation dialog: HeroUI's Modal again, sharing all of its plumbing with
 * `dialog.tsx` through `modal-shell.tsx`. Three things make it an *alert* dialog:
 *
 *  - `isDismissable={false}`, so clicking the backdrop does not dismiss it. Radix's
 *    AlertDialog blocks outside dismissal for the same reason: a destructive action
 *    should be confirmed or cancelled deliberately, not closed by a stray click. (Escape
 *    still closes, which Radix also allowed.)
 *  - `hideCloseButton`, since the footer's Cancel is the way out. HeroUI would
 *    otherwise draw an X in the corner that no alert dialog here has ever had.
 *  - `AlertDialogAction` and `AlertDialogCancel` close the dialog after running their
 *    own `onClick`. Radix's equivalents did that implicitly, and 43 call sites are
 *    written assuming it — none of them close the dialog by hand.
 *
 * Both action buttons render the app's real `Button`. Before the migration they
 * borrowed its class list through an exported `buttonVariants`; that no longer exists,
 * because a button's appearance now comes from HeroUI's own variants and those only
 * apply to an actual HeroUI Button.
 */

export type AlertDialogProps = ModalRootProps;

export interface AlertDialogTriggerProps {
  /** Accepted and ignored — the child is always cloned rather than wrapped. */
  asChild?: boolean;
  children: React.ReactElement;
}

/** Marker: `AlertDialog` pulls this out of its children and renders it outside the modal. */
const AlertDialogTrigger = (_props: AlertDialogTriggerProps) => null;
AlertDialogTrigger.displayName = "AlertDialogTrigger";

const AlertDialog = (props: AlertDialogProps) => (
  <ModalShell {...props} triggerType={AlertDialogTrigger} isDismissable={false} hideCloseButton />
);

const AlertDialogContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => (
    <ContentSlot
      ref={ref}
      className={cn(
        "my-0 w-full max-w-lg gap-4 overflow-y-visible rounded-lg border bg-background p-6 text-foreground shadow-card sm:my-0",
        className,
      )}
      {...props}
    />
  ),
);
AlertDialogContent.displayName = "AlertDialogContent";

const AlertDialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-2 text-center sm:text-end", className)} {...props} />
);
AlertDialogHeader.displayName = "AlertDialogHeader";

const AlertDialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
AlertDialogFooter.displayName = "AlertDialogFooter";

const AlertDialogTitle = React.forwardRef<HTMLHeadingElement, React.ComponentPropsWithoutRef<"h2">>(
  ({ className, ...props }, ref) => (
    <TitleSlot ref={ref} as="h2" className={cn(TITLE_SLOT_RESET, "text-lg font-semibold", className)} {...props} />
  ),
);
AlertDialogTitle.displayName = "AlertDialogTitle";

export interface AlertDialogDescriptionProps extends React.ComponentPropsWithoutRef<"p"> {
  /**
   * Renders the single child element in place of the `<p>`, merging classes onto it.
   *
   * One call site needs this: its confirmation body is a `<div>` holding paragraphs and
   * a summary table, which is not valid inside a `<p>`. It is the one piece of Radix's
   * `asChild` that had a real use here, so it is reimplemented rather than dropped.
   */
  asChild?: boolean;
}

const AlertDialogDescription = React.forwardRef<HTMLParagraphElement, AlertDialogDescriptionProps>(
  ({ className, asChild, children, ...props }, ref) => {
    const base = cn(DESCRIPTION_SLOT_RESET, "text-sm text-muted-foreground", className);

    if (asChild && React.isValidElement<{ className?: string; children?: React.ReactNode }>(children)) {
      return (
        <DescriptionSlot
          ref={ref}
          as={children.type as React.ElementType}
          className={cn(base, children.props.className)}
          {...props}
        >
          {children.props.children}
        </DescriptionSlot>
      );
    }

    return (
      <DescriptionSlot ref={ref} as="p" className={base} {...props}>
        {children}
      </DescriptionSlot>
    );
  },
);
AlertDialogDescription.displayName = "AlertDialogDescription";

/**
 * Runs the caller's handler, then closes — the behaviour Radix's Action/Cancel had.
 *
 * The return type is taken from `ButtonProps` rather than written out: HeroUI types
 * `onClick` as an intersection with react-aria's own handler, which is keyed to
 * `FocusableElement` rather than `HTMLButtonElement`, and a hand-written
 * `MouseEvent<HTMLButtonElement>` signature does not satisfy it.
 */
const useClosingClick = (onClick: ButtonProps["onClick"]): NonNullable<ButtonProps["onClick"]> => {
  const modal = useModalClose();

  return (event) => {
    onClick?.(event);
    if (!event.defaultPrevented) modal?.setOpen(false);
  };
};

const AlertDialogAction = React.forwardRef<HTMLButtonElement, ButtonProps>(({ onClick, ...props }, ref) => {
  const handleClick = useClosingClick(onClick);

  return <Button ref={ref} onClick={handleClick} {...props} />;
});
AlertDialogAction.displayName = "AlertDialogAction";

const AlertDialogCancel = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, onClick, ...props }, ref) => {
  const handleClick = useClosingClick(onClick);

  return (
    <Button ref={ref} variant="outline" className={cn("mt-2 sm:mt-0", className)} onClick={handleClick} {...props} />
  );
});
AlertDialogCancel.displayName = "AlertDialogCancel";

export {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
};
