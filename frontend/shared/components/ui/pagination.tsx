import * as React from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET } from "@shared/components/ui/touch-target";
import { useTranslation } from "react-i18next";

// ─── Custom Hook: usePagination ───────────────────────────────────────────────

export interface UsePaginationOptions {
  totalItems: number;
  pageSize: number;
  currentPage?: number;
  siblingCount?: number;
  onChange?: (page: number, offset: number) => void;
}

export type PaginationRangeItem = number | "ellipsis-start" | "ellipsis-end";

export function usePagination({
  totalItems,
  pageSize,
  currentPage = 1,
  siblingCount = 1,
  onChange,
}: UsePaginationOptions) {
  // Recompute total pages
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));

  // Clamp current page to [1, totalPages]
  const clampedPage = React.useMemo(
    () => Math.max(1, Math.min(currentPage, totalPages)),
    [currentPage, totalPages]
  );

  // Single point of 0-based offset conversion
  const offset = (clampedPage - 1) * pageSize;

  const setPage = React.useCallback(
    (page: number) => {
      const next = Math.max(1, Math.min(page, totalPages));
      const nextOffset = (next - 1) * pageSize;
      onChange?.(next, nextOffset);
    },
    [totalPages, pageSize, onChange]
  );

  // Generate page range array (e.g. [1, "ellipsis-start", 4, 5, 6, "ellipsis-end", 10])
  const paginationRange = React.useMemo<PaginationRangeItem[]>(() => {
    const totalPageNumbers = siblingCount + 5; // 1 + first + last + current + 2*siblings

    if (totalPageNumbers >= totalPages) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const leftSiblingIndex = Math.max(clampedPage - siblingCount, 1);
    const rightSiblingIndex = Math.min(clampedPage + siblingCount, totalPages);

    const shouldShowLeftEllipsis = leftSiblingIndex > 2;
    const shouldShowRightEllipsis = rightSiblingIndex < totalPages - 1;

    const firstPageIndex = 1;
    const lastPageIndex = totalPages;

    if (!shouldShowLeftEllipsis && shouldShowRightEllipsis) {
      const leftItemCount = 3 + 2 * siblingCount;
      const leftRange = Array.from({ length: leftItemCount }, (_, i) => i + 1);
      return [...leftRange, "ellipsis-end", lastPageIndex];
    }

    if (shouldShowLeftEllipsis && !shouldShowRightEllipsis) {
      const rightItemCount = 3 + 2 * siblingCount;
      const rightRange = Array.from({ length: rightItemCount }, (_, i) => totalPages - rightItemCount + i + 1);
      return [firstPageIndex, "ellipsis-start", ...rightRange];
    }

    if (shouldShowLeftEllipsis && shouldShowRightEllipsis) {
      const middleRange = Array.from(
        { length: rightSiblingIndex - leftSiblingIndex + 1 },
        (_, i) => leftSiblingIndex + i
      );
      return [firstPageIndex, "ellipsis-start", ...middleRange, "ellipsis-end", lastPageIndex];
    }

    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }, [totalPages, siblingCount, clampedPage]);

  return {
    currentPage: clampedPage,
    totalPages,
    offset,
    paginationRange,
    setPage,
    isFirstPage: clampedPage === 1,
    isLastPage: clampedPage === totalPages,
  };
}

// ─── Component 1: Pagination (<nav aria-label="pagination">) ─────────────────

export interface PaginationProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
}

export const Pagination = React.forwardRef<HTMLElement, PaginationProps>(
  ({ className, children, "aria-label": ariaLabel, ...props }, ref) => {
    const { t } = useTranslation();
    return <nav
      ref={ref}
      role="navigation"
      aria-label={ariaLabel ?? t('pagination')}
      className={cn("mx-auto flex w-full justify-center font-sans text-sm", className)}
      {...props}
    >
      {children}
    </nav>;
  }
);
Pagination.displayName = "Pagination";

// ─── Component 2: PaginationContent (<ul>) ───────────────────────────────────

export const PaginationContent = React.forwardRef<HTMLUListElement, React.HTMLAttributes<HTMLUListElement>>(
  ({ className, ...props }, ref) => (
    <ul ref={ref} className={cn("flex flex-wrap items-center gap-1 list-none p-0 m-0", className)} {...props} />
  )
);
PaginationContent.displayName = "PaginationContent";

// ─── Component 3: PaginationItem (<li>) ──────────────────────────────────────

export const PaginationItem = React.forwardRef<HTMLLIElement, React.LiHTMLAttributes<HTMLLIElement>>(
  ({ className, ...props }, ref) => <li ref={ref} className={cn("", className)} {...props} />
);
PaginationItem.displayName = "PaginationItem";

// ─── Component 4: PaginationLink (<button> / <a>) ────────────────────────────

export interface PaginationLinkProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isActive?: boolean;
  size?: "default" | "sm" | "icon";
}

export const PaginationLink = React.forwardRef<HTMLButtonElement, PaginationLinkProps>(
  ({ isActive, size = "icon", className, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-current={isActive ? "page" : undefined}
      className={cn(
        // < sm already gets 44px below; TOUCH_TARGET also covers touch tablets at sm+.
        TOUCH_TARGET,
        "inline-flex items-center justify-center rounded-lg text-sm font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed select-none",
        isActive
          ? "bg-primary text-primary-foreground font-bold shadow-sm"
          : "hover:bg-accent hover:text-accent-foreground text-foreground border border-input bg-background",
        size === "icon" && "h-11 w-11 min-w-[2.75rem] sm:h-8 sm:w-8 sm:min-w-[2rem]",
        size === "sm" && "h-11 px-2.5 sm:h-8",
        size === "default" && "h-11 px-3.5 sm:h-9",
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
);
PaginationLink.displayName = "PaginationLink";

// ─── Component 5 & 6: PaginationPrevious / PaginationNext ────────────────────

export interface PaginationButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  disabled?: boolean;
}

export const PaginationPrevious = React.forwardRef<HTMLButtonElement, PaginationButtonProps>(
  ({ className, disabled, children, ...props }, ref) => {
    const { t } = useTranslation();
    return <PaginationLink
      ref={ref}
      aria-label={t('previousPage')}
      disabled={disabled}
      size="sm"
      className={cn("gap-1 ps-2.5", className)}
      {...props}
    >
      <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      <span>{children || t('previousPage')}</span>
    </PaginationLink>;
  }
);
PaginationPrevious.displayName = "PaginationPrevious";

export const PaginationNext = React.forwardRef<HTMLButtonElement, PaginationButtonProps>(
  ({ className, disabled, children, ...props }, ref) => {
    const { t } = useTranslation();
    return <PaginationLink
      ref={ref}
      aria-label={t('nextPageLabel')}
      disabled={disabled}
      size="sm"
      className={cn("gap-1 pe-2.5", className)}
      {...props}
    >
      <span>{children || t('nextPageLabel')}</span>
      <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
    </PaginationLink>;
  }
);
PaginationNext.displayName = "PaginationNext";

// ─── Component 7: PaginationEllipsis (…) ──────────────────────────────────────

export const PaginationEllipsis = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn("flex h-8 w-8 items-center justify-center text-muted-foreground select-none", className)}
      {...props}
    >
      <MoreHorizontal className="h-4 w-4" />
      <span className="sr-only">More pages</span>
    </span>
  )
);
PaginationEllipsis.displayName = "PaginationEllipsis";

// ─── Pre-configured Controlled High-Level Component ───────────────────────────

export interface SimplePaginationProps {
  totalItems: number;
  pageSize: number;
  currentPage: number;
  onPageChange: (page: number, offset: number) => void;
  siblingCount?: number;
  className?: string;
}

export function SimplePagination({
  totalItems,
  pageSize,
  currentPage,
  onPageChange,
  siblingCount = 1,
  className,
}: Readonly<SimplePaginationProps>) {
  const {
    currentPage: page,
    totalPages,
    paginationRange,
    setPage,
    isFirstPage,
    isLastPage,
  } = usePagination({
    totalItems,
    pageSize,
    currentPage,
    siblingCount,
    onChange: onPageChange,
  });

  if (totalPages <= 1) return null;

  return (
    <Pagination className={className}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious disabled={isFirstPage} onClick={() => setPage(page - 1)} />
        </PaginationItem>

        {paginationRange.map((item, index) => {
          if (item === "ellipsis-start" || item === "ellipsis-end") {
            return (
              <PaginationItem key={`${item}-${index}`}>
                <PaginationEllipsis />
              </PaginationItem>
            );
          }

          return (
            <PaginationItem key={item}>
              <PaginationLink isActive={item === page} onClick={() => setPage(item)}>
                {item}
              </PaginationLink>
            </PaginationItem>
          );
        })}

        <PaginationItem>
          <PaginationNext disabled={isLastPage} onClick={() => setPage(page + 1)} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
