import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

/**
 * A plain styled `<div>` — no component library involved. React Aria's `Chip`
 * wrapped only for its colour tokens (no interactivity, nothing removable or
 * clickable anywhere this is used), so building directly on the app's own
 * `bg-primary`/`bg-secondary`/`bg-destructive` tokens is strictly simpler and
 * drops a dependency instead of trading it for React Aria Components, which
 * has no badge/chip primitive either (pure presentation has no behavior to
 * delegate).
 */
const badgeVariants = cva(
  "inline-flex h-auto items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "border-border text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: Readonly<BadgeProps>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
