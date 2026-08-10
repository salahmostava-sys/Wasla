import * as React from "react";
import { cn } from "@shared/lib/utils";

// ─── Component: Marquee (Auto-scrolling Horizontal Strip) ────────────────────

export interface MarqueeProps extends React.HTMLAttributes<HTMLDivElement> {
  speed?: number; // duration in seconds (default 25s)
  direction?: "left" | "right";
  pauseOnHover?: boolean;
  repeat?: number;
  className?: string;
  children: React.ReactNode;
}

export const Marquee = React.forwardRef<HTMLDivElement, MarqueeProps>(
  (
    {
      speed = 25,
      direction = "left",
      pauseOnHover = true,
      repeat = 2,
      className,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        role="region"
        aria-label="Auto scrolling content marquee"
        className={cn(
          "group relative flex w-full overflow-hidden select-none font-sans py-2",
          // Edge Fade Mask using CSS mask-image linear-gradient
          "[mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]",
          "[webkit-mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]",
          className
        )}
        {...props}
      >
        <style>{`
          @keyframes marquee-scroll {
            0% { transform: translateX(0%); }
            100% { transform: translateX(-50%); }
          }
          .animate-marquee-track {
            animation: marquee-scroll linear infinite;
          }
        `}</style>

        <div
          className={cn(
            "flex shrink-0 items-center justify-around gap-6 min-w-full animate-marquee-track",
            pauseOnHover && "group-hover:[animation-play-state:paused]",
            // Accessibility: prefers-reduced-motion fallback stops motion
            "motion-reduce:animate-none motion-reduce:transform-none"
          )}
          style={{
            animationDuration: `${speed}s`,
            animationDirection: direction === "right" ? "reverse" : "normal",
          }}
        >
          {Array.from({ length: repeat }).map((_, i) => (
            <React.Fragment key={i}>{children}</React.Fragment>
          ))}
        </div>
      </div>
    );
  }
);
Marquee.displayName = "Marquee";
