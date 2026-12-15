import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Utility: Get Initials from Name ──────────────────────────────────────────

export function getInitials(name?: string): string {
  if (!name || typeof name !== "string") return "?";
  const trimmed = name.trim();
  if (!trimmed) return "?";

  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";
  return (first + last).toUpperCase();
}

// ─── Component: AvatarFallback (shadcn/ui / Chakra API) ───────────────────────

export interface AvatarFallbackProps extends React.HTMLAttributes<HTMLSpanElement> {
  children?: React.ReactNode;
}

export const AvatarFallback = React.forwardRef<HTMLSpanElement, AvatarFallbackProps>(
  ({ children, className, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          "flex h-full w-full items-center justify-center rounded-full bg-muted text-muted-foreground font-bold dark:bg-muted/80 dark:text-foreground select-none",
          className
        )}
        {...props}
      >
        {children}
      </span>
    );
  }
);
AvatarFallback.displayName = "AvatarFallback";

// ─── Component: Avatar (MUI / Radix / React Aria API) ────────────────────────────

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string | null;
  alt?: string;
  name?: string;
  fallback?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** Optional custom ring color class, defaults to theme background */
  ringColorClass?: string;
}

const sizeClasses = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-14 w-14 text-lg",
};

type AvatarContentProps = Pick<AvatarProps, "src" | "alt" | "name" | "fallback" | "children"> & {
  showImage: boolean;
  initials: string;
  onImageError: () => void;
};

type AvatarImageProps = Pick<AvatarProps, "src" | "alt" | "name"> & { onError: () => void };

function AvatarImage({ src, alt, name, onError }: Readonly<AvatarImageProps>) {
  return <img src={src ?? undefined} alt={alt || name || "Avatar"} onError={onError} className="h-full w-full object-cover rounded-full" />;
}

function AvatarContent({ src, alt, name, fallback, children, showImage, initials, onImageError }: Readonly<AvatarContentProps>) {
  if (showImage) return <AvatarImage src={src} alt={alt} name={name} onError={onImageError} />;
  return fallback || children || <span>{initials}</span>;
}

export const Avatar = React.forwardRef<HTMLDivElement, AvatarProps>(
  (
    {
      src,
      alt,
      name,
      fallback,
      size = "md",
      ringColorClass = "ring-background",
      className,
      style,
      children,
      ...props
    },
    ref
  ) => {
    const [imageError, setImageError] = React.useState(false);

    React.useEffect(() => {
      setImageError(false);
    }, [src]);

    const showImage = Boolean(src) && !imageError;
    const initials = getInitials(name || alt);

    return (
      <div
        ref={ref}
        style={style}
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center rounded-full font-bold select-none transition-transform duration-150 overflow-hidden",
          "ring-2",
          ringColorClass,
          !showImage && "bg-muted text-muted-foreground dark:bg-muted/80 dark:text-foreground",
          sizeClasses[size],
          className
        )}
        {...props}
      >
        <AvatarContent
          src={src}
          alt={alt}
          name={name}
          fallback={fallback}
          showImage={showImage}
          initials={initials}
          onImageError={() => setImageError(true)}
        >
          {children}
        </AvatarContent>
      </div>
    );
  }
);
Avatar.displayName = "Avatar";

// ─── Component: AvatarGroupCount (shadcn/ui / MUI overflow symbol) ───────────

export interface AvatarGroupCountProps extends React.HTMLAttributes<HTMLDivElement> {
  count: number;
  size?: "sm" | "md" | "lg" | "xl";
  ringColorClass?: string;
}

export const AvatarGroupCount = React.forwardRef<HTMLDivElement, AvatarGroupCountProps>(
  ({ count, size = "md", ringColorClass = "ring-background", className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        aria-label={`${count} more members`}
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none transition-transform duration-150",
          "bg-muted text-muted-foreground dark:bg-muted/80 dark:text-foreground",
          "ring-2",
          ringColorClass,
          sizeClasses[size],
          className
        )}
        {...props}
      >
        +{count}
      </div>
    );
  }
);
AvatarGroupCount.displayName = "AvatarGroupCount";

// ─── Component: AvatarGroup (MUI AvatarGroup / Ant Facepile) ──────────────────

export interface AvatarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Maximum number of visible avatars to show before displaying +N surplus */
  max?: number;
  /** Total count of items if passing avatars as children or custom users array */
  total?: number;
  /** Stacking order: 'first-on-top' (MUI default) or 'last-on-top' */
  stackingOrder?: "first-on-top" | "last-on-top";
  size?: "sm" | "md" | "lg" | "xl";
  /** Color class for the background separator ring around every avatar */
  ringColorClass?: string;
  /** Optional users data array */
  users?: Array<{ id: string | number; name?: string; src?: string | null; alt?: string }>;
  children?: React.ReactNode;
}

export const AvatarGroup = React.forwardRef<HTMLDivElement, AvatarGroupProps>(
  (
    {
      max = 4,
      total,
      stackingOrder = "first-on-top",
      size = "md",
      ringColorClass = "ring-background",
      users,
      children,
      className,
      ...props
    },
    ref
  ) => {
    const avatarItems = React.useMemo(() => {
      if (users && users.length > 0) {
        return users.map((u) => (
          <Avatar key={u.id} src={u.src} name={u.name} alt={u.alt || u.name} size={size} ringColorClass={ringColorClass} />
        ));
      }
      return React.Children.toArray(children).filter(React.isValidElement);
    }, [users, children, size, ringColorClass]);

    const totalCount = total !== undefined ? total : avatarItems.length;
    const visibleCount = max > 0 ? Math.min(avatarItems.length, max) : avatarItems.length;
    const visibleItems = avatarItems.slice(0, visibleCount);
    const surplusCount = totalCount > visibleCount ? totalCount - visibleCount : 0;

    return (
      <div
        ref={ref}
        role="group"
        aria-label={`Avatar group with ${totalCount} members`}
        className={cn("inline-flex items-center p-0.5 overflow-visible", className)}
        {...props}
      >
        {visibleItems.map((item, index) => {
          const zIndex = stackingOrder === "first-on-top" ? visibleCount + 1 - index : index + 1;

          return (
            <div
              key={React.isValidElement(item) && item.key ? item.key : index}
              style={{ zIndex }}
              className={cn(
                "relative hover:z-30",
                index > 0 && "-ml-3 rtl:-mr-3"
              )}
            >
              {React.isValidElement<AvatarProps>(item)
                ? React.cloneElement(item, {
                    size: item.props.size || size,
                    ringColorClass: item.props.ringColorClass || ringColorClass,
                  })
                : item}
            </div>
          );
        })}

        {/* Overflow +N Surplus Avatar */}
        {surplusCount > 0 && (
          <div
            style={{ zIndex: stackingOrder === "first-on-top" ? 1 : visibleCount + 2 }}
            className="-ml-3 rtl:-mr-3 relative"
          >
            <AvatarGroupCount count={surplusCount} size={size} ringColorClass={ringColorClass} />
          </div>
        )}
      </div>
    );
  }
);
AvatarGroup.displayName = "AvatarGroup";
