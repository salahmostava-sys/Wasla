import * as React from "react";
import {
  Card as HeroCard,
  CardBody as HeroCardBody,
  CardFooter as HeroCardFooter,
  CardHeader as HeroCardHeader,
} from "@heroui/react";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI builds these four with its own polymorphic `forwardRef`, whose public prop
 * type does not declare `ref` and — for `Card`, which can render as a button when
 * `isPressable` — types `onClick` for `HTMLButtonElement`. Both are accurate about
 * HeroUI and wrong for the plain `<div>` these render as here, so each is retyped
 * once as what it actually is at this call site: a div that takes a ref.
 *
 * The casts are confined to these four lines. Everything below them is checked
 * against the app's own `React.HTMLAttributes<HTMLDivElement>` signature, which is
 * what the ~6 call sites were already written against.
 */
type DivSlot<Extra = unknown> = React.ForwardRefExoticComponent<
  React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement> & Extra
>;

const CardRoot = HeroCard as unknown as DivSlot<{ radius?: "none" | "sm" | "md" | "lg" }>;
const CardHeaderSlot = HeroCardHeader as unknown as DivSlot;
const CardBodySlot = HeroCardBody as unknown as DivSlot;
const CardFooterSlot = HeroCardFooter as unknown as DivSlot;

/**
 * HeroUI's Card under this app's `Card / CardHeader / CardTitle / CardDescription
 * / CardContent / CardFooter` API. `CardContent` is HeroUI's `CardBody`; the
 * title and description slots have no HeroUI counterpart and stay as headings.
 *
 * HeroUI's card layout (a flex column, so a footer sinks to the bottom of a
 * stretched card) is kept. What is overridden is everything HeroUI decides that
 * this app had already decided differently — and three of those would be bugs,
 * not just restyling:
 *
 *  - `overflow-visible` on the base. HeroUI clips its card so images meet the
 *    rounded corner; this app puts dropdowns, selects and popovers inside cards,
 *    and the previous plain-`div` card did not clip. Left as `overflow-hidden`,
 *    any menu opening past the card edge would be cut off.
 *  - `overflow-y-visible` on the body. HeroUI's body is a scroll container, so a
 *    card taller than its content would grow an inner scrollbar the app never had.
 *  - `text-start` on the body, replacing HeroUI's hard-coded `text-left`, which
 *    is wrong in an RTL app.
 *
 * Shadow and radius are NOT overridden, and that is deliberate. `tailwind.heroui.js`
 * already maps HeroUI's `medium` shadow to `0px 8px 28px …` and its `medium` radius
 * to `0.75rem` — the same values as the app's own `shadow-card` and `rounded-lg`
 * (`var(--radius)`). So HeroUI's default `shadow="md"` plus `radius="md"` render the
 * app's card, and the header/footer inherit matching `rounded-t-medium`/`rounded-b-medium`.
 *
 * Overriding them by class was tried and is worse: tailwind-merge does not treat
 * `shadow-medium` and `shadow-card` as conflicting, because HeroUI registers its
 * own t-shirt scale under the same group while `card` is an app-specific key it
 * has never heard of. Both classes survived the merge and which one applied came
 * down to CSS source order rather than anything written here.
 */

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <CardRoot
    ref={ref}
    radius="md"
    className={cn("overflow-visible border bg-card text-card-foreground", className)}
    {...props}
  />
));
Card.displayName = "Card";

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <CardHeaderSlot ref={ref} className={cn("flex-col items-start space-y-1.5 p-5", className)} {...props} />
  ),
);
CardHeader.displayName = "CardHeader";

const CardTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    // Generic heading wrapper; callers are required to pass accessible text via children.
    <h3 ref={ref} className={cn("text-base font-bold leading-tight", className)} {...props} /> // NOSONAR
  ),
);
CardTitle.displayName = "CardTitle";

const CardDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
  ),
);
CardDescription.displayName = "CardDescription";

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <CardBodySlot ref={ref} className={cn("overflow-y-visible p-5 pt-0 text-start", className)} {...props} />
  ),
);
CardContent.displayName = "CardContent";

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <CardFooterSlot ref={ref} className={cn("items-center overflow-visible p-5 pt-0", className)} {...props} />
  ),
);
CardFooter.displayName = "CardFooter";

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
