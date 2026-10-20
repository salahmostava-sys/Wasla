import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface BentoGridProps extends React.HTMLAttributes<HTMLDivElement> {
  cols?: 1 | 2 | 3 | 4 | 5 | 6;
  children: React.ReactNode;
}

export interface BentoCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  colSpan?: 1 | 2 | 3 | 4;
  rowSpan?: 1 | 2 | 3 | 4;
  badge?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  graphic?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

// ─── Component 1: BentoGrid (Grid Container Skeleton) ───────────────────────

const colsClasses = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
  5: "grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5",
  6: "grid-cols-1 sm:grid-cols-3 md:grid-cols-6",
};

export const BentoGrid = React.forwardRef<HTMLDivElement, BentoGridProps>(
  ({ cols = 4, className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        role="region"
        aria-label="Feature bento grid"
        className={cn(
          "grid gap-4 sm:gap-6 auto-rows-[180px] font-sans w-full p-1",
          colsClasses[cols],
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
BentoGrid.displayName = "BentoGrid";

// ─── Component 2: BentoCard (Spanning Tile) ──────────────────────────────────

const colSpanClasses = {
  1: "col-span-1",
  2: "col-span-1 md:col-span-2",
  3: "col-span-1 md:col-span-3",
  4: "col-span-1 md:col-span-4",
};

const rowSpanClasses = {
  1: "row-span-1",
  2: "row-span-1 md:row-span-2",
  3: "row-span-1 md:row-span-3",
  4: "row-span-1 md:row-span-4",
};

export const BentoCard = React.forwardRef<HTMLDivElement, BentoCardProps>(
  (
    {
      colSpan = 1,
      rowSpan = 1,
      badge,
      title,
      description,
      graphic,
      footer,
      className,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        data-col-span={colSpan}
        data-row-span={rowSpan}
        className={cn(
          "group relative flex flex-col justify-between overflow-hidden rounded-lg border border-border/60 bg-card p-5 sm:p-6 text-card-foreground shadow-sm transition-[box-shadow,border-color] duration-300 hover:shadow-md hover:border-primary/40",
          colSpanClasses[colSpan],
          rowSpanClasses[rowSpan],
          className
        )}
        {...props}
      >
        {/* Top Header & Badge Slot */}
        <div className="flex items-start justify-between gap-3 z-10">
          {badge && (
            <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary border border-primary/20">
              {badge}
            </span>
          )}
        </div>

        {/* Graphic / Illustration Background / Foreground Slot */}
        {graphic && (
          <div className="my-3 flex-1 flex items-center justify-center overflow-hidden transition-transform duration-500 group-hover:scale-105">
            {graphic}
          </div>
        )}

        {/* Body Content (Children or Title + Description) */}
        {children || (
          <div className="z-10 mt-auto space-y-1.5">
            {title && (
              <h3 className="text-base font-bold leading-snug text-foreground tracking-tight">
                {title}
              </h3>
            )}
            {description && (
              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                {description}
              </p>
            )}
          </div>
        )}

        {/* Footer Actions Slot */}
        {footer && <div className="z-10 mt-4 pt-3 border-t border-border/40">{footer}</div>}
      </div>
    );
  }
);
BentoCard.displayName = "BentoCard";
