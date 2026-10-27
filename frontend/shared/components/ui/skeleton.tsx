import type React from "react";
import { cn } from "@shared/lib/utils";

/**
 * A plain loading placeholder — no component library involved, React Aria
 * Components included, since a skeleton is pure presentation with no
 * interaction or accessibility semantics to delegate.
 *
 * `relative overflow-hidden` + the `before:` pseudo-element sweeping across
 * is this app's own shimmer (replacing React Aria's built-in one), using the
 * `shimmer` keyframes in tailwind.config.js; `prefers-reduced-motion`
 * collapses it like every other animation (see index.css).
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      // A stable handle for tests that count placeholders, independent of the
      // animation technique.
      data-slot="skeleton"
      className={cn(
        "relative overflow-hidden rounded-md bg-muted",
        "before:absolute before:inset-0 before:-translate-x-full before:animate-shimmer",
        "before:bg-gradient-to-r before:from-transparent before:via-white/40 before:to-transparent",
        className,
      )}
      {...props}
    />
  );
}

const range = (count: number) => Array.from({ length: Math.max(0, Math.floor(count)) }, (_, index) => index);

interface SkeletonTableRowsProps {
  /** Number of `<td>` per row — match the table's visible column count. */
  columns: number;
  /** Placeholder row count. Defaults to 5. */
  rows?: number;
  /** Extra classes for each placeholder bar. */
  barClassName?: string;
}

/**
 * Placeholder `<tr>` rows for a table whose request is still pending.
 *
 * DESIGN.md §4: a pending table shows row-shaped skeletons, never its empty
 * state — an empty body under "0 results" reads as "there is no data" and invites
 * people to re-enter records that exist. Drop this inside the table's own
 * `<tbody>` so the header, widths and density stay exactly those of the loaded
 * table, and set `aria-busy` on the `<table>` while it renders.
 */
function SkeletonTableRows({ columns, rows = 5, barClassName }: Readonly<SkeletonTableRowsProps>) {
  return (
    <>
      {range(rows).map((row) => (
        <tr key={`skeleton-row-${row}`} data-slot="skeleton-row">
          {range(columns).map((column) => (
            <td key={`skeleton-cell-${column}`}>
              <Skeleton className={cn("mx-auto h-4 w-full max-w-24 rounded", barClassName)} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

interface SkeletonPageProps {
  /** Announced to assistive tech ("Loading…"); rendered visually hidden. */
  label: string;
  /**
   * `page` — title, KPI strip and a table block (route-level loaders).
   * `section` — a title line and rows (cards, panels, tabs).
   */
  variant?: "page" | "section";
  className?: string;
}

/**
 * Skeleton for a page or section that has not loaded yet — the replacement for the
 * centred circular spinner (DESIGN.md §4: "No circular spinners"). Its blocks follow
 * the shape every operational page shares (title, KPI strip, dense table), so the
 * layout does not jump when content arrives.
 */
function SkeletonPage({ label, variant = "page", className }: Readonly<SkeletonPageProps>) {
  const rows = variant === "page" ? 6 : 4;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-slot="skeleton-page"
      data-variant={variant}
      className={cn("w-full space-y-4", variant === "page" ? "p-4 md:p-6" : "p-4", className)}
    >
      <span className="sr-only">{label}</span>
      <div className="space-y-2" aria-hidden="true">
        <Skeleton className={variant === "page" ? "h-7 w-48" : "h-5 w-40"} />
        <Skeleton className="h-4 w-full max-w-72" />
      </div>
      {variant === "page" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {range(4).map((index) => (
            <Skeleton key={`skeleton-kpi-${index}`} className="h-24 rounded-lg" />
          ))}
        </div>
      )}
      <div className="space-y-2 rounded-lg border border-border p-3" aria-hidden="true">
        <Skeleton className="h-9 w-full" />
        {range(rows).map((index) => (
          <Skeleton key={`skeleton-line-${index}`} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}

export { Skeleton, SkeletonPage, SkeletonTableRows };
