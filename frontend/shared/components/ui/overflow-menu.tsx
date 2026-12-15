import * as React from "react";
import { MoreHorizontal, MoreVertical } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET, TOUCH_TARGET_HEIGHT } from "@shared/components/ui/touch-target";
import { useTl } from "@app/i18n/literals";

export interface MenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export interface OverflowMenuProps extends React.HTMLAttributes<HTMLDivElement> {
  items: MenuItem[];
  variant?: "meatballs" | "kebab";
  label?: string;
  /** Edge the popup lines up with. Resolved logically: "left" = inline-start, "right" = inline-end, so it mirrors in RTL. */
  align?: "left" | "right";
  className?: string;
}

function menuIcon(variant?: string) {
  return variant === "meatballs" ? MoreHorizontal : MoreVertical;
}

export function OverflowMenu({
  items,
  variant = "kebab",
  label,
  align = "left",
  className,
  ...props
}: Readonly<OverflowMenuProps>) {
  const tl = useTl();
  const resolvedLabel = label ?? tl("خيارات إضافية");
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();

  const focusMenuItem = React.useCallback((index: number) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not(:disabled)'
    );
    if (!buttons || buttons.length === 0) return;
    const bounded = ((index % buttons.length) + buttons.length) % buttons.length;
    buttons[bounded]?.focus();
  }, []);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        requestAnimationFrame(() => focusMenuItem(e.key === "ArrowUp" ? -1 : 0));
      } else {
        focusMenuItem(e.key === "ArrowUp" ? -1 : 0);
      }
    }
  };

  const menuTarget = (key: string, index: number, last: number) => {
    const targets = new Map([
      ['ArrowDown', index + 1],
      ['ArrowUp', index <= 0 ? last : index - 1],
      ['Home', 0],
      ['End', last],
    ]);
    return targets.get(key);
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? []
    );
    if (buttons.length === 0) return;
    const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    const target = menuTarget(e.key, activeIndex, buttons.length - 1);
    if (target !== undefined) {
      e.preventDefault();
      focusMenuItem(target);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const IconComponent = menuIcon(variant);

  return (
    <div ref={containerRef} className={cn("relative inline-block text-start font-sans", className)} {...props}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={resolvedLabel}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          TOUCH_TARGET,
          "flex h-8 w-8 items-center justify-center rounded-lg border border-input bg-background text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary shadow-xs"
        )}
      >
        <IconComponent className="h-4 w-4" />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu" tabIndex={-1}
          aria-label={resolvedLabel}
          onKeyDown={handleMenuKeyDown}
          className={cn(
            "absolute z-50 mt-1.5 w-48 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-float animate-in fade-in-50 zoom-in-95 p-1 space-y-0.5",
            align === "right" ? "end-0" : "start-0"
          )}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.onClick?.();
                setIsOpen(false);
                triggerRef.current?.focus();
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
