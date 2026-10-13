import * as React from "react";
import { Chip } from "@heroui/react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@shared/lib/utils";

/**
 * HeroUI's Chip under the app's `Badge` API.
 *
 * `variant` maps onto Chip's own `variant`/`color` pair, so the colours come from
 * HeroUI (and therefore from the bridged design tokens) rather than from a private
 * class list. `destructive` becomes `danger` — the name HeroUI uses for the same
 * token; `tailwind.heroui.js` maps it to the app's `--destructive`.
 *
 * `badgeVariants` survives as the geometry layer only. The app's badge is smaller
 * and bolder than any Chip size (`text-xs`, `font-bold`, `py-0.5`, height driven by
 * content instead of a fixed `h-7`), so those classes are still applied on top —
 * `h-auto` in particular, since every Chip size pins a height.
 */
const badgeVariants = cva(
  "h-auto rounded-full border px-2.5 py-0.5 text-xs font-bold transition-colors focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent hover:bg-primary/80",
        secondary: "border-transparent hover:bg-secondary/80",
        destructive: "border-transparent hover:bg-destructive/80",
        outline: "text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * `color` is dropped from the div attributes on purpose. `React.HTMLAttributes`
 * still carries the legacy HTML `color` attribute as `string`, and since the props
 * are spread onto `<Chip>` — which has a `color` prop of its own with a fixed set
 * of values — leaving it in meant the spread silently overrode the colour chosen
 * from `variant` below, with `string` where HeroUI wanted one of six literals. No
 * call site sets it, and it does nothing on a div.
 */
export interface BadgeProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "color">,
    VariantProps<typeof badgeVariants> {}

type BadgeVariant = NonNullable<BadgeProps["variant"]>;

/**
 * Which Chip renders each app variant. `outline` is the only unfilled one.
 *
 * The two HeroUI values are spelled out as literal unions rather than pulled from
 * `ChipProps` or `React.ComponentProps<typeof Chip>`. Both of those widen `variant`
 * and `color` to `string` — HeroUI's polymorphic `as` typing resolves to the loose
 * branch outside JSX — while `<Chip>` itself only accepts the literals, so a Record
 * built on either type fails to satisfy the very component it was derived from.
 */
type ChipLook = {
  variant: "solid" | "bordered";
  color: "primary" | "secondary" | "danger" | "default";
};

const CHIP_VARIANT: Record<BadgeVariant, ChipLook> = {
  default: { variant: "solid", color: "primary" },
  secondary: { variant: "solid", color: "secondary" },
  destructive: { variant: "solid", color: "danger" },
  outline: { variant: "bordered", color: "default" },
};

function Badge({ className, variant, children, ...props }: Readonly<BadgeProps>) {
  const chip = CHIP_VARIANT[variant ?? "default"];

  return (
    <Chip
      variant={chip.variant}
      color={chip.color}
      classNames={{
        base: cn(badgeVariants({ variant }), className),
        // Chip wraps children in a content span, and three things about that span
        // have to be undone for the badge to look like it always has:
        //  - its horizontal padding, which would stack with the base's `px-2.5`;
        //  - `font-normal`, which sits closer to the text than the base's
        //    `font-bold` and so would win — badges would silently stop being bold.
        //    It has to be displaced by a real `font-*` class rather than by
        //    `[font-weight:inherit]`: tailwind-merge does not read an arbitrary
        //    property as conflicting with `font-normal`, so both survived and CSS
        //    order decided the weight. The cost is that `className="font-medium"`
        //    no longer reaches the label — no call site does that, and the app's
        //    badge is bold by definition;
        //  - its not being a flex row, which several call sites assume when they
        //    pass `gap-*` to space an icon from the label. `gap-[inherit]` picks up
        //    whatever gap the caller set on the base and stays at `normal` otherwise.
        content: "flex items-center gap-[inherit] p-0 font-bold",
      }}
      {...props}
    >
      {children}
    </Chip>
  );
}

export { Badge, badgeVariants };
