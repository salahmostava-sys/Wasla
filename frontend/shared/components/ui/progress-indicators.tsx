import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@shared/lib/utils";

// ─── Component 1: Indeterminate Spinner ───────────────────────────────────────

export interface SpinnerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "md" | "lg" | "xl";
  label?: string;
}

const spinnerSizes = {
  sm: "h-4 w-4 stroke-[2.5]",
  md: "h-6 w-6 stroke-[2.5]",
  lg: "h-8 w-8 stroke-[2.5]",
  xl: "h-12 w-12 stroke-[2.5]",
};

export const Spinner = React.forwardRef<HTMLDivElement, SpinnerProps>(
  ({ size = "md", label = "Loading...", className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        role="progressbar"
        aria-label={label}
        aria-valuetext={label}
        className={cn("inline-flex items-center justify-center text-primary", className)}
        {...props}
      >
        <Loader2 className={cn("animate-spin", spinnerSizes[size])} />
        <span className="sr-only">{label}</span>
      </div>
    );
  }
);
Spinner.displayName = "Spinner";

// ─── Component 2: Determinate Progress Ring (Circular Arc) ────────────────────

export interface ProgressRingProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number; // 0-100
  size?: number; // diameter in px (default 60)
  strokeWidth?: number; // stroke width in px (default 6)
  showLabel?: boolean;
  label?: string;
}

export const ProgressRing = React.forwardRef<HTMLDivElement, ProgressRingProps>(
  (
    {
      value,
      size = 64,
      strokeWidth = 6,
      showLabel = true,
      label,
      className,
      ...props
    },
    ref
  ) => {
    const clampedValue = Math.max(0, Math.min(100, Math.round(value)));
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (clampedValue / 100) * circumference;

    const accessibleLabel = label || `${clampedValue}% complete`;

    return (
      <div
        ref={ref}
        role="progressbar"
        aria-valuenow={clampedValue}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={accessibleLabel}
        className={cn("relative inline-flex items-center justify-center font-sans", className)}
        style={{ width: size, height: size }}
        {...props}
      >
        <svg width={size} height={size} className="rotate-[-90deg]">
          {/* Progress Track (Background Rail) */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            className="stroke-muted/40 fill-none"
          />
          {/* Progress Fill (Circular Arc) */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="stroke-primary fill-none transition-[stroke-dashoffset] duration-500 ease-in-out"
          />
        </svg>

        {/* Percentage Label */}
        {showLabel && (
          <span className="absolute text-xs font-bold text-foreground">
            {clampedValue}%
          </span>
        )}
      </div>
    );
  }
);
ProgressRing.displayName = "ProgressRing";

// ─── Component 3: Determinate Linear Progress Bar (<progress>) ────────────────

export interface ProgressBarProps
  extends React.ProgressHTMLAttributes<HTMLProgressElement> {
  value: number; // 0-100
  max?: number;
  showLabel?: boolean;
  label?: string;
  className?: string;
}

export const ProgressBar = React.forwardRef<HTMLProgressElement, ProgressBarProps>(
  (
    {
      value,
      max = 100,
      showLabel = false,
      label = "Progress",
      className,
      ...props
    },
    ref
  ) => {
    const clampedValue = Math.max(0, Math.min(max, Math.round(value)));
    const percentage = Math.round((clampedValue / max) * 100);

    return (
      <div className={cn("w-full font-sans text-xs", className)}>
        {(label || showLabel) && (
          <div className="flex items-center justify-between mb-1.5 font-semibold text-foreground">
            <span>{label}</span>
            {showLabel && <span className="text-muted-foreground">{percentage}%</span>}
          </div>
        )}

        {/* Linear Progress Bar using HTML <progress> */}
        <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/40">
          <progress
            ref={ref}
            value={clampedValue}
            max={max}
            aria-valuenow={clampedValue}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-label={label}
            className="sr-only"
            {...props}
          />
          {/* Custom Track Fill */}
          <div
            className="h-full bg-primary rounded-full transition-all duration-500 ease-in-out"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  }
);
ProgressBar.displayName = "ProgressBar";
