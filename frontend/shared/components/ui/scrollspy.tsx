import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface ScrollspySection {
  id: string;
  title: string;
  level?: 1 | 2 | 3;
}

export interface UseScrollspyOptions {
  /** Array of section HTML element IDs to watch */
  sectionIds: string[];
  /** rootMargin for IntersectionObserver to offset sticky header height (default: "-80px 0px -60% 0px") */
  rootMargin?: string;
  /** Intersection threshold (default: 0) */
  threshold?: number | number[];
  /** Default active section ID if none in view */
  defaultActiveId?: string;
}

// ─── Hook: useScrollspy ──────────────────────────────────────────────────────

export function useScrollspy({
  sectionIds,
  rootMargin = "-80px 0px -60% 0px",
  threshold = 0,
  defaultActiveId,
}: UseScrollspyOptions) {
  const [activeId, setActiveId] = React.useState<string>(defaultActiveId || sectionIds[0] || "");

  React.useEffect(() => {
    if (typeof window === "undefined" || sectionIds.length === 0) return;

    // Track intersection entries to select the uppermost visible section
    const visibleSections = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            visibleSections.set(entry.target.id, entry.boundingClientRect.top);
          } else {
            visibleSections.delete(entry.target.id);
          }
        });

        if (visibleSections.size > 0) {
          // Sort visible sections by top position and select the uppermost one
          const sorted = Array.from(visibleSections.entries()).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
          const topSectionId = sorted[0]?.[0];
          if (topSectionId) {
            setActiveId(topSectionId);
          }
        }
      },
      {
        rootMargin,
        threshold,
      }
    );

    // Observe all section elements matching sectionIds
    const observedElements: HTMLElement[] = [];
    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        observer.observe(el);
        observedElements.push(el);
      }
    });

    return () => {
      observedElements.forEach((el) => observer.unobserve(el));
      observer.disconnect();
    };
  }, [sectionIds, rootMargin, threshold]);

  return [activeId, setActiveId] as const;
}

// ─── Component: ScrollspyNav (<nav aria-label="On this page">) ───────────────

export interface ScrollspyNavProps extends React.HTMLAttributes<HTMLElement> {
  sections: ScrollspySection[];
  activeId?: string;
  onSectionSelect?: (id: string) => void;
  rootMargin?: string;
  headerOffset?: number;
  navTitle?: string;
  className?: string;
}

export const ScrollspyNav = React.forwardRef<HTMLElement, ScrollspyNavProps>(
  (
    {
      sections,
      activeId: customActiveId,
      onSectionSelect,
      rootMargin = "-80px 0px -60% 0px",
      headerOffset = 80,
      navTitle = "On this page",
      className,
      ...props
    },
    ref
  ) => {
    const sectionIds = React.useMemo(() => sections.map((s) => s.id), [sections]);

    const [hookActiveId, setHookActiveId] = useScrollspy({
      sectionIds,
      rootMargin,
      defaultActiveId: sections[0]?.id,
    });

    const activeId = customActiveId !== undefined ? customActiveId : hookActiveId;

    const handleLinkClick = (id: string, e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      onSectionSelect?.(id);
      setHookActiveId(id);

      const targetEl = document.getElementById(id);
      if (targetEl) {
        const targetTop = targetEl.getBoundingClientRect().top + window.scrollY - headerOffset;
        window.scrollTo({
          top: targetTop,
          behavior: "smooth",
        });
        window.history.pushState(null, "", `#${id}`);
      }
    };

    return (
      <nav
        ref={ref}
        aria-label={navTitle}
        className={cn(
          "sticky top-20 flex flex-col gap-2 w-64 max-h-[calc(100vh-6rem)] overflow-y-auto p-4 rounded-xl border border-border bg-card/60 backdrop-blur-sm text-sm font-sans shadow-sm",
          className
        )}
        {...props}
      >
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
          {navTitle}
        </p>

        <div className="relative flex flex-col border-l-2 border-border/40 pl-0 space-y-1">
          {sections.map((section) => {
            const isActive = section.id === activeId;
            const levelIndent = section.level === 2 ? "pl-3" : section.level === 3 ? "pl-5" : "pl-2";

            return (
              <a
                key={section.id}
                href={`#${section.id}`}
                aria-current={isActive ? "location" : undefined}
                onClick={(e) => handleLinkClick(section.id, e)}
                className={cn(
                  "relative py-1 pr-2 text-xs transition-all duration-200 block truncate rounded-r-md hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  levelIndent,
                  isActive
                    ? "font-bold text-primary bg-primary/10 border-l-2 border-primary -ml-[2px]"
                    : "text-muted-foreground font-normal hover:text-foreground"
                )}
              >
                {section.title}
              </a>
            );
          })}
        </div>
      </nav>
    );
  }
);
ScrollspyNav.displayName = "ScrollspyNav";
