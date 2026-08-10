import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@shared/lib/utils";

// ─── Component 1: Native Modal Dialog (<dialog> + showModal()) ───────────────

export interface NativeModalDialogProps
  extends React.DialogHTMLAttributes<HTMLDialogElement> {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
}

export const NativeModalDialog = React.forwardRef<
  HTMLDialogElement,
  NativeModalDialogProps
>(({ isOpen, onClose, title, description, children, className, ...props }, ref) => {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  React.useImperativeHandle(ref, () => dialogRef.current!);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Fallback if already open or polyfilled
          dialog.setAttribute("open", "");
        }
      }
    } else {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      }
    }
  }, [isOpen]);

  // Handle native cancel event (Escape key)
  const handleCancel = (e: React.SyntheticEvent) => {
    e.preventDefault();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={handleCancel}
      className={cn(
        "fixed inset-0 m-auto z-50 max-w-lg w-full rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs font-sans animate-in fade-in-50 zoom-in-95 focus:outline-none",
        className
      )}
      {...props}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          {title && <h2 className="text-lg font-bold text-foreground">{title}</h2>}
          {description && (
            <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4">{children}</div>
    </dialog>
  );
});
NativeModalDialog.displayName = "NativeModalDialog";

// ─── Component 2: Side Drawer (Slide-Over Panel) ─────────────────────────────

export interface SideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  side?: "right" | "left";
  children: React.ReactNode;
  className?: string;
}

export function SideDrawer({
  isOpen,
  onClose,
  title,
  side = "right",
  children,
  className,
}: Readonly<SideDrawerProps>) {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex font-sans">
      {/* Scrim Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in-50"
      />

      {/* Drawer Surface */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || "Side drawer"}
        className={cn(
          "fixed top-0 bottom-0 z-50 flex flex-col w-full max-w-md bg-card p-6 text-card-foreground shadow-2xl border-border transition-transform animate-in duration-300",
          side === "right"
            ? "right-0 border-l slide-in-from-right"
            : "left-0 border-r slide-in-from-left",
          className
        )}
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-border mb-4">
          {title && <h3 className="text-base font-bold text-foreground">{title}</h3>}
          <button
            type="button"
            aria-label="Close drawer"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

// ─── Component 3: Bottom Sheet (Mobile / Compact Actions) ─────────────────────

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function BottomSheet({
  isOpen,
  onClose,
  title,
  children,
  className,
}: Readonly<BottomSheetProps>) {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end font-sans">
      {/* Scrim Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in-50"
      />

      {/* Bottom Sheet Surface */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || "Bottom sheet"}
        className={cn(
          "relative z-50 w-full max-h-[85vh] rounded-t-3xl border-t border-border bg-card p-6 text-card-foreground shadow-2xl slide-in-from-bottom duration-300 overflow-y-auto",
          className
        )}
      >
        {/* Handle Bar */}
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-muted-foreground/30" />

        <div className="flex items-center justify-between gap-4 pb-3 border-b border-border mb-4">
          {title && <h3 className="text-base font-bold text-foreground">{title}</h3>}
          <button
            type="button"
            aria-label="Close sheet"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">{children}</div>
      </div>
    </div>
  );
}
