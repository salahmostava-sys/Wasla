import * as React from "react";
import { Button as HeroButton, type ButtonProps as HeroButtonProps } from "@heroui/react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@shared/lib/utils";
import { TOUCH_TARGET } from "@shared/components/ui/touch-target";

/**
 * HeroUI's Button under the app's `variant` / `size` API — 86 call sites, so the
 * prop names stay exactly as they were.
 *
 * ── Where the styling comes from ─────────────────────────────────────────────
 * Colours are HeroUI's, via `variant`/`color`. They resolve through
 * tailwind.heroui.js to the same tokens the old class list named literally, and
 * HeroUI's `radius: medium` is already `var(--radius)` — the app's `rounded-lg`. So
 * there is no colour or corner override here at all, and hover is now HeroUI's
 * `data-[hover=true]:opacity-hover` everywhere instead of a per-variant `/90`,
 * `/80` shade.
 *
 * `buttonOverrides` is only the short list of places the app's button genuinely
 * differs from HeroUI's:
 *
 *  - `font-bold`, against HeroUI's `font-normal` base;
 *  - `text-sm` for every size, against HeroUI's per-size `text-tiny`/`text-small`/
 *    `text-medium` ramp;
 *  - `min-w-0`, against HeroUI's `min-w-max` plus a per-size floor (`min-w-20` at
 *    md). Without it every button would be at least 80px wide, and the toolbar and
 *    table-row buttons in this app are narrower than that;
 *  - the heights: 38px (default) and 40px (lg), where HeroUI has 40 and 48;
 *  - a 44×44px floor on coarse pointers (`TOUCH_TARGET`, DESIGN.md §6), so every
 *    size — including the 32px `sm` and the caller-shrunk `h-7 w-7` icon buttons —
 *    is a full tap target on touch while desktop keeps the compact heights above.
 *
 * ── Two behavioural details ──────────────────────────────────────────────────
 * `disabled` is translated to `isDisabled` rather than passed through. HeroUI reads
 * only the latter, so a pass-through would disable the element while leaving it
 * looking enabled and still carrying react-aria's press handlers.
 *
 * `type` is forwarded untouched, which means it keeps HeroUI's `"button"` default
 * rather than the `"submit"` a bare `<button>` would have had. That was checked
 * against the codebase rather than assumed: there are two `<form>` elements and
 * both give their submit button an explicit `type="submit"`, so nothing relied on
 * the implicit default.
 *
 * `asChild` is gone — it was Radix's mechanism and had exactly one caller. HeroUI's
 * own `as` prop replaces it; see app/pages/NotFound.tsx, which renders the button as
 * a router `Link`.
 */
const buttonOverrides = cva(
  `min-w-0 ${TOUCH_TARGET} text-sm font-semibold leading-none [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
  {
    variants: {
      variant: {
        default: "",
        destructive: "",
        // The app's "outline" is a white button with a light hairline — not HeroUI's
        // transparent 2px bordered one, and not the darker field outline: a button is
        // identified by its label, so it does not need the 3:1 edge an empty input does.
        // `border` walks HeroUI's `border-medium` (2px) back to 1px.
        outline:
          "border border-border-strong bg-card text-foreground hover:bg-muted hover:border-[var(--ds-border-strong)]",
        secondary: "",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[38px] px-4 py-2",
        sm: "h-8 px-3",
        lg: "h-10 px-6",
        icon: "h-[38px] w-[38px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type AppVariant = NonNullable<NonNullable<VariantProps<typeof buttonOverrides>["variant"]>>;
type AppSize = NonNullable<NonNullable<VariantProps<typeof buttonOverrides>["size"]>>;

/**
 * The HeroUI `variant`/`color` pair behind each app variant, and the size behind
 * each app size. Both are spelled out as literal unions because HeroUI's exported
 * `ButtonProps` widens them to `string` — its polymorphic `as` typing resolves to
 * the loose branch outside JSX — so a table derived from that type would not
 * satisfy `<Button>` itself.
 */
const HERO_LOOK: Record<
  AppVariant,
  { variant: "solid" | "bordered" | "light"; color: "primary" | "secondary" | "danger" | "default" }
> = {
  default: { variant: "solid", color: "primary" },
  destructive: { variant: "solid", color: "danger" },
  secondary: { variant: "solid", color: "secondary" },
  outline: { variant: "bordered", color: "default" },
  ghost: { variant: "light", color: "default" },
  link: { variant: "light", color: "primary" },
};

/** HeroUI has no `icon` size; it has `isIconOnly`, which squares the button off. */
const HERO_SIZE: Record<AppSize, { size: "sm" | "md" | "lg"; isIconOnly: boolean }> = {
  default: { size: "md", isIconOnly: false },
  sm: { size: "sm", isIconOnly: false },
  lg: { size: "lg", isIconOnly: false },
  icon: { size: "md", isIconOnly: true },
};

// HeroUI's ripple uses a lazy motion update that can outlive jsdom's window during
// test teardown. Keep production press feedback intact while making test cleanup
// deterministic.
const disableAnimationInTests = import.meta.env.MODE === "test";

/** What this adapter owns, as opposed to what it forwards to HeroUI. */
type ButtonOwnProps = VariantProps<typeof buttonOverrides> & { disabled?: boolean };

type ForwardedHeroProps = Omit<
  HeroButtonProps,
  "variant" | "size" | "color" | "radius" | "isDisabled" | "isIconOnly" | "as"
>;

/**
 * `as` is generic so the props of the element being rendered are checked too.
 *
 * HeroUI's Button is polymorphic, but its polymorphism lives in the component's
 * *type* (`MergeWithAs`), not in the exported `ButtonProps` — so wrapping it in a
 * plain `forwardRef<HTMLButtonElement, ButtonProps>` silently drops it, and
 * `<Button as={Link} to="/">` stops compiling because nothing knows `Link` needs
 * `to`. Re-declaring the generic here restores it, which is what replaced Radix's
 * `asChild`.
 */
export type ButtonProps<T extends React.ElementType = "button"> = ButtonOwnProps &
  ForwardedHeroProps & { as?: T } & Omit<
    React.ComponentPropsWithoutRef<T>,
    // `color` is dropped for the same reason as in badge.tsx: the DOM props still
    // carry the legacy HTML `color` attribute as `string`, and since props are spread
    // onto `<HeroButton>` last, leaving it in lets it override the colour chosen from
    // `variant` — with `string` where HeroUI wants one of six literals.
    keyof ButtonOwnProps | keyof ForwardedHeroProps | "as" | "color"
  >;

const ButtonBase = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, disabled, ...props }, ref) => {
    const look = HERO_LOOK[variant ?? "default"];
    const dimensions = HERO_SIZE[size ?? "default"];

    return (
      <HeroButton
        ref={ref}
        data-ds-control="button"
        variant={look.variant}
        color={look.color}
        size={dimensions.size}
        // HeroUI ties corner radius to size — `rounded-small` at sm, `rounded-large`
        // at lg. The app uses one radius for every button, so it is pinned to the
        // middle step, which the bridge already defines as `var(--radius)`.
        radius="md"
        isIconOnly={dimensions.isIconOnly}
        disableAnimation={disableAnimationInTests}
        isDisabled={disabled}
        className={cn(buttonOverrides({ variant, size }), className)}
        {...props}
      />
    );
  },
);
ButtonBase.displayName = "Button";

/**
 * `React.forwardRef` cannot itself be generic, so the generic is reattached here.
 * The runtime component is unchanged — this only widens what TypeScript will accept
 * for `as`.
 */
const Button = ButtonBase as <T extends React.ElementType = "button">(
  props: ButtonProps<T> & { ref?: React.Ref<Element> },
) => React.ReactElement | null;

export { Button };
