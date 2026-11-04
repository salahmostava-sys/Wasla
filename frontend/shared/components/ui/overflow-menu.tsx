import * as React from "react";
import { MoreHorizontal, MoreVertical, Menu as HamburgerIcon } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET, TOUCH_TARGET_HEIGHT } from "@shared/components/ui/touch-target";

// ─── Types & Interfaces ────────────────(──────────────────────────────────────

export interface MenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

// ─── Component 1: OverflowMenu (Meatballs / Kebab Menu Button) ────────────────

export interface OverflowMenuProps extends React.HTMLAttributes<HTMLDivElement> {
  items: MenuItem[];
  variant?: "meatballs" | "kebab"; // horizontal vs vertical dots
  label?: string;
  /** Edge the popup lines up with. Resolved logically: "left" = inline-start, "right" = inline-end, so it mirrors in RTL. */
  align?: "left" | "right";
  className?: string;
}

export function OverflowMenu({
  items,
  variant = "kebab",
  label = "More options",
  align = "left",
  className,
  ...props
}: Readonly<OverflowMenuProps>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();

  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const IconComponent = variant === "meatballs" ? MoreHorizontal : MoreVertical;

  return (
    <div ref={containerRef} className={cn("relative inline-block text-start font-sans", className)} {...props}>
      {/* Trigger Button with aria-haspopup="menu" */}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={label}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(TOUCH_TARGET, "flex h-8 w-8 items-center justify-center rounded-lg border border-input bg-background text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary shadow-xs")}
      >
        <IconComponent className="h-4 w-4" />
      </button>

      {/* Dropdown Menu Popup (role="menu") */}
      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute z-50 mt-1.5 w-48 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg animate-in fade-in-50 zoom-in-95 p-1 space-y-0.5",
            align === "right" ? "end-0" : "start-0"
          )}
        >
          {items.map((item) => (
            <button
              key={item.id}
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.onClick?.();
                setIsOpen(false);
              }}
              className={cn(
                TOUCH_TARGET_HEIGHT,
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors select-none text-start focus-visible:outline-hidden focus-visible:bg-accent",
                item.destructive
                  ? "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10"
                  : "hover:bg-accent hover:text-accent-foreground text-foreground",
                item.disabled && "opacity-40 cursor-not-allowed"
              )}
            >
              {item.icon && <span className="h-3.5 w-3.5 shrink-0">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Component 2: HamburgerButton (Main Nav Drawer Trigger) ───────────────────

export interface HamburgerButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  targetDrawerId: string;
  isOpen?: boolean;
  onToggle?: () => void;
}

export const HamburgerButton = React.forwardRef<HTMLButtonElement, HamburgerButtonProps>(
  ({ targetDrawerId, isOpen = false, onToggle, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-label="Open main navigation menu"
      aria-controls={targetDrawerId}
      aria-expanded={isOpen}
      onClick={onToggle}
      className={cn(
        TOUCH_TARGET,
        "flex h-9 w-9 items-center justify-center rounded-xl border border-input bg-background text-foreground hover:bg-accent transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary shadow-xs",
        className
      )}
      {...props}
    >
      <HamburgerIcon className="h-5 w-5" />
    </button>
  )
);
HamburgerButton.displayName = "HamburgerButton";

// ─── Component 3: CommandButton (Action with Punctuation Ellipsis "Command…") ─

export interface CommandButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  requiresInput?: boolean;
  children: string;
}

export const CommandButton = React.forwardRef<HTMLButtonElement, CommandButtonProps>(
  ({ requiresInput = true, children, className, ...props }, ref) => {
    // Append Unicode ellipsis "…" if command requires additional user input/dialog
    const labelText = requiresInput && !children.endsWith("…") ? `${children}…` : children;

    return (
      <button
        ref={ref}
        type="button"
        className={cn(
          TOUCH_TARGET,
          "inline-flex items-center justify-center rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors",
          className
        )}
        {...props}
      >
        {labelText}
      </button>
    );
  }
);
CommandButton.displayName = "CommandButton";
