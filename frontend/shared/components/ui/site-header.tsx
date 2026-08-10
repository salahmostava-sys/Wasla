import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface NavItem {
  href: string;
  label: string;
  badge?: string | number;
}

export interface SiteHeaderProps extends React.HTMLAttributes<HTMLElement> {
  brand?: React.ReactNode;
  navItems?: NavItem[];
  currentPath?: string;
  actions?: React.ReactNode;
  sticky?: boolean;
}

// ─── Component 1: NavLink (Item with aria-current="page") ─────────────────────

export interface NavLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  isCurrent?: boolean;
  badge?: string | number;
}

export const NavLink = React.forwardRef<HTMLAnchorElement, NavLinkProps>(
  ({ href, isCurrent, badge, className, children, ...props }, ref) => {
    return (
      <a
        ref={ref}
        href={href}
        aria-current={isCurrent ? "page" : undefined}
        className={cn(
          "relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-all duration-200 text-muted-foreground hover:text-foreground hover:bg-accent/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          // Styling driven strictly off the aria-current="page" attribute state
          "aria-[current=page]:font-bold aria-[current=page]:text-primary aria-[current=page]:bg-primary/10 aria-[current=page]:shadow-xs",
          className
        )}
        {...props}
      >
        <span>{children}</span>
        {badge !== undefined && (
          <span className="rounded-full bg-primary/20 text-primary px-1.5 py-0.5 text-[10px] font-bold leading-none">
            {badge}
          </span>
        )}
      </a>
    );
  }
);
NavLink.displayName = "NavLink";

// ─── Component 2: Navbar (<nav aria-label="Main">) ────────────────────────────

export interface NavbarProps extends React.HTMLAttributes<HTMLElement> {
  ariaLabel?: string;
}

export const Navbar = React.forwardRef<HTMLElement, NavbarProps>(
  ({ ariaLabel = "Main", className, children, ...props }, ref) => {
    return (
      <nav
        ref={ref}
        aria-label={ariaLabel}
        className={cn("flex items-center gap-1 font-sans text-sm", className)}
        {...props}
      >
        {children}
      </nav>
    );
  }
);
Navbar.displayName = "Navbar";

// ─── Component 3: SiteHeader (<header role="banner">) ─────────────────────────

export const SiteHeader = React.forwardRef<HTMLElement, SiteHeaderProps>(
  (
    {
      brand,
      navItems = [],
      currentPath = "/",
      actions,
      sticky = true,
      className,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <header
        ref={ref}
        role="banner"
        className={cn(
          "w-full border-b border-border/60 bg-background/95 backdrop-blur-md transition-all z-40",
          sticky && "sticky top-0",
          className
        )}
        {...props}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* 1. Brand Mark (Outside <nav>) */}
          <div className="flex items-center gap-3 shrink-0">
            {brand || (
              <a href="/" className="flex items-center gap-2 font-black text-base text-foreground tracking-tight hover:opacity-90">
                <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-extrabold text-sm">
                  W
                </div>
                <span>Wasla</span>
              </a>
            )}
          </div>

          {/* 2. Navigation Region (<nav aria-label="Main"> wrapping ONLY destination links) */}
          {children || (
            <Navbar>
              {navItems.map((item) => {
                const isCurrent = currentPath === item.href || (item.href !== "/" && currentPath.startsWith(item.href));
                return (
                  <NavLink key={item.href} href={item.href} isCurrent={isCurrent} badge={item.badge}>
                    {item.label}
                  </NavLink>
                );
              })}
            </Navbar>
          )}

          {/* 3. Action Buttons (Outside <nav>) */}
          <div className="flex items-center gap-2 shrink-0">{actions}</div>
        </div>
      </header>
    );
  }
);
SiteHeader.displayName = "SiteHeader";
