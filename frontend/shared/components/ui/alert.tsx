import * as React from "react";
import { type VariantProps, cva } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

/**
 * A plain `role="alert"` block under the `Alert / AlertTitle / AlertDescription`
 * API — no component library, since an alert is pure presentation (React Aria
 * Components has no alert primitive either).
 *
 * Every call site writes an icon, a title and a description as children. `Alert`
 * sorts them into slots: the `AlertTitle` and `AlertDescription` markers name which
 * is which, and anything left over (in practice a lucide icon) becomes the icon.
 * The icon is a flex sibling, so it follows the writing direction — the class-based
 * original hard-coded `left-4` and put it on the wrong side in Arabic.
 */

const alertVariants = cva("flex w-full items-start gap-3 rounded-lg border p-4", {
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
    <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props}>
      {icons.length > 0 && <span className="mt-0.5 shrink-0">{icons[0]}</span>}
      <div className="min-w-0 flex-1 space-y-1">
        {title && <div className="font-medium leading-none tracking-tight">{title}</div>}
        {description && <div className="text-sm [&_p]:leading-relaxed">{description}</div>}
      </div>
    </div>
  );
});
Alert.displayName = "Alert";

export { Alert, AlertTitle, AlertDescription };
