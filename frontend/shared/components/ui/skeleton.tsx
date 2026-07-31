import type React from "react";
import { Skeleton as HeroSkeleton } from "@heroui/react";
import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Skeleton, kept to this app's placeholder contract.
 *
 * Two adjustments, both because every one of the ~17 call sites uses this as a
 * standalone block (`<Skeleton className="h-4 w-32" />`) rather than as a wrapper
 * around content, which is what HeroUI's own component is shaped for:
 *
 *  - `bg-muted rounded-md` restores the default surface and corner the previous
 *    implementation had. HeroUI's base brings `bg-content3` and no rounding.
 *  - `after:bg-transparent` switches off HeroUI's second background layer. That
 *    layer is painted at `-z-10`, i.e. *behind* the base's own background, so a
 *    caller passing a translucent colour — `bg-muted/40` and `bg-muted/60` are
 *    both used — would see content3 through it and get a more opaque block than
 *    asked for. With the layer off the caller's `bg-*` is the only surface, so
 *    `className` keeps behaving exactly as it did before the migration.
 *
 * Both need a `dark:` twin. tailwind-merge only drops a class that conflicts with
 * the *same* variant, so HeroUI's `dark:bg-content2` / `dark:after:bg-content2`
 * survive an unprefixed override and would otherwise take over the moment the
 * theme flips — the app is themed via a `dark` class, so this is not hypothetical.
 *
 * The shimmer (HeroUI's `before:` gradient) replaces the old `animate-pulse` and
 * is the visible difference: loading blocks now shimmer like every other HeroUI
 * loading state in the app.
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <HeroSkeleton
      // A stable handle for tests that count placeholders. Before the migration they
      // matched on `.animate-pulse`, which tied them to the animation technique —
      // exactly the coupling that broke when the shimmer replaced the pulse.
      data-slot="skeleton"
      className={cn(
        "rounded-md bg-muted after:bg-transparent dark:bg-muted dark:after:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
