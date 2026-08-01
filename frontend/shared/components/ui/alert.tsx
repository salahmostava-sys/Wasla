import * as React from "react";
import { Alert as HeroAlert } from "@heroui/react";
import { type VariantProps, cva } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Alert under the `Alert / AlertTitle / AlertDescription` API.
 *
 * Like the tooltip, the two libraries disagree about shape rather than about
 * behaviour: every call site writes an icon, a title and a description as children,
 * while HeroUI takes `icon`, `title` and `description` as props and lays out its own
 * slots. `Alert` reads its children and sorts them into those three props — the
 * `AlertTitle` and `AlertDescription` markers name which is which, and anything left
 * over (in practice a lucide icon) becomes the icon.
 *
 * `variant="destructive"` maps to HeroUI's `danger` colour, which
 * tailwind.heroui.js points at the app's `--destructive`. The default variant becomes
 * HeroUI's neutral `default`.
 *
 * Sorting children this way also fixes something the class-based version did by hand:
 * it positioned the icon with `[&>svg]:absolute [&>svg]:left-4` and reserved room with
 * `[&>svg~*]:pl-7`, which is left-hard-coded and so put the icon on the wrong side in
 * Arabic. HeroUI's icon slot is a flex sibling and follows the writing direction.
 */

const alertVariants = cva("w-full rounded-lg border p-4", {
  variants: {
    variant: {
      default: "bg-background text-foreground",
      destructive: "border-destructive/50 text-destructive dark:border-destructive",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

/** Marker: `Alert` reads these props rather than rendering them. */
const AlertTitle = (_props: React.HTMLAttributes<HTMLHeadingElement>) => null;
AlertTitle.displayName = "AlertTitle";

/** Marker: `Alert` reads these props rather than rendering them. */
const AlertDescription = (_props: React.HTMLAttributes<HTMLParagraphElement>) => null;
AlertDescription.displayName = "AlertDescription";

export interface AlertProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title" | "color">,
    VariantProps<typeof alertVariants> {}

const HERO_COLOR = {
  default: "default",
  destructive: "danger",
} as const;

const Alert = React.forwardRef<HTMLDivElement, AlertProps>(({ className, variant, children, ...props }, ref) => {
  let title: React.ReactNode;
  let description: React.ReactNode;
  const icons: React.ReactNode[] = [];

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) {
      // Bare strings and numbers read as body copy, not as an icon.
      if (child !== null && child !== undefined && child !== false) description ??= child;
      return;
    }
    if (child.type === AlertTitle) title = (child.props as React.PropsWithChildren).children;
    else if (child.type === AlertDescription) description = (child.props as React.PropsWithChildren).children;
    else icons.push(child);
  });

  return (
    <HeroAlert
      ref={ref}
      color={HERO_COLOR[variant ?? "default"]}
      variant="bordered"
      title={title}
      description={description}
      icon={icons.length > 0 ? icons[0] : undefined}
      hideIcon={icons.length === 0}
      classNames={{ base: cn(alertVariants({ variant }), className) }}
      {...props}
    />
  );
});
Alert.displayName = "Alert";

export { Alert, AlertTitle, AlertDescription };
