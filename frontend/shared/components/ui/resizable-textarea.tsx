import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export type ResizeMode = "vertical" | "none" | "both" | "horizontal";

export interface ResizableTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  resizeMode?: ResizeMode;
  minHeight?: number | string;
  maxHeight?: number | string;
  label?: string;
  errorMessage?: string;
  showCustomGripIcon?: boolean;
}

// ─── Component: ResizableTextarea ─────────────────────────────────────────────

export const ResizableTextarea = React.forwardRef<
  HTMLTextAreaElement,
  ResizableTextareaProps
>(
  (
    {
      resizeMode = "vertical",
      minHeight = 80,
      maxHeight = 320,
      label,
      errorMessage,
      showCustomGripIcon = true,
      className,
      style,
      disabled,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const fieldId = props.id ?? generatedId;
    const resizeClass =
      resizeMode === "vertical"
        ? "resize-y"
        : resizeMode === "none"
        ? "resize-none"
        : resizeMode === "horizontal"
        ? "resize-x"
        : "resize";

    const customStyles: React.CSSProperties = {
      minHeight: typeof minHeight === "number" ? `${minHeight}px` : minHeight,
      maxHeight: typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight,
      ...style,
    };

    return (
      <div className="relative w-full font-sans text-sm">
        {label && (
          <label id={`${fieldId}-label`} htmlFor={fieldId} className="block text-xs font-semibold mb-1.5 text-foreground">
            {label}
          </label>
        )}

        <div className="relative w-full">
          <textarea
            ref={ref}
            disabled={disabled}
            style={customStyles}
            className={cn(
              "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground transition-colors shadow-xs focus:outline-hidden focus:ring-2 focus:ring-primary/30 focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed",
              resizeClass,
              // WebKit resizer styling
              "[&::-webkit-resizer]:bg-transparent [&::-webkit-resizer]:border-l [&::-webkit-resizer]:border-t [&::-webkit-resizer]:border-muted-foreground/30",
              className
            )}
            {...props}
            id={fieldId}
          />

          {/* Optional Visual Size Grip Icon Overlay for cross-browser indicator */}
          {showCustomGripIcon && resizeMode !== "none" && !disabled && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1.5 right-1.5 flex flex-col items-end gap-0.5 opacity-40 text-muted-foreground"
            >
              <div className="h-0.5 w-3 bg-current rotate-[-45deg] origin-bottom-right rounded-full" />
              <div className="h-0.5 w-2 bg-current rotate-[-45deg] origin-bottom-right rounded-full" />
              <div className="h-0.5 w-1 bg-current rotate-[-45deg] origin-bottom-right rounded-full" />
            </div>
          )}
        </div>

        {errorMessage && (
          <p className="mt-1 text-xs text-destructive font-medium">
            {errorMessage}
          </p>
        )}
      </div>
    );
  }
);
ResizableTextarea.displayName = "ResizableTextarea";
