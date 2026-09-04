import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { useTranslation } from "react-i18next";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface StepStage {
  id: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
}

export type StepState = "completed" | "current" | "upcoming";

interface StepsContextValue {
  activeStep: number;
  totalSteps: number;
  onStepClick?: (stepIndex: number) => void;
  allowJumpAhead?: boolean;
}

const StepsContext = React.createContext<StepsContextValue | null>(null);

function useStepsContext() {
  const context = React.useContext(StepsContext);
  if (!context) {
    throw new Error("Steps compound components must be used within a <Steps> provider");
  }
  return context;
}

// ─── Main Root Component: Steps (<ol>) ───────────────────────────────────────

export interface StepsProps extends React.OlHTMLAttributes<HTMLOListElement> {
  /** Zero-based index of the currently active step */
  activeStep: number;
  /** Optional callback when a step is clicked */
  onStepClick?: (stepIndex: number) => void;
  /**
   * Whether users can click to jump ahead to future uncompleted steps.
   * Default is false to prevent skipping validation/unreached stages.
   */
  allowJumpAhead?: boolean;
  children: React.ReactNode;
}

export const Steps = React.forwardRef<HTMLOListElement, StepsProps>(
  (
    {
      activeStep,
      onStepClick,
      allowJumpAhead = false,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const childrenArray = React.Children.toArray(children);
    const totalSteps = childrenArray.length;

    // Clamp activeStep to valid range [0, totalSteps - 1] to prevent invalid aria-current states
    const safeActiveStep = Math.max(0, Math.min(activeStep, totalSteps > 0 ? totalSteps - 1 : 0));

    const contextValue = React.useMemo(
      () => ({
        activeStep: safeActiveStep,
        totalSteps,
        onStepClick,
        allowJumpAhead,
      }),
      [safeActiveStep, totalSteps, onStepClick, allowJumpAhead]
    );

    return (
      <StepsContext.Provider value={contextValue}>
        <ol
          ref={ref}
          role="list"
          className={cn(
            "flex w-full items-center justify-between gap-2 sm:gap-4 font-sans text-sm list-none p-0 m-0",
            className
          )}
          {...props}
        >
          {children}
        </ol>
      </StepsContext.Provider>
    );
  }
);
Steps.displayName = "Steps";

// ─── Stage Item Component: Steps.Item (<li>) ─────────────────────────────────

export interface StepsItemProps extends React.LiHTMLAttributes<HTMLLIElement> {
  stepIndex: number;
  title?: string;
  children: React.ReactNode;
}

export const StepsItem = React.forwardRef<HTMLLIElement, StepsItemProps>(
  ({ stepIndex, title, className, children, onClick, ...props }, ref) => {
    const { activeStep, totalSteps, onStepClick, allowJumpAhead } = useStepsContext();
    const { t } = useTranslation();

    // Single source of truth derived strictly from current activeStep
    const isCompleted = stepIndex < activeStep;
    const isCurrent = stepIndex === activeStep;
    const isUpcoming = stepIndex > activeStep;

    const stepState: StepState = isCompleted
      ? "completed"
      : isCurrent
      ? "current"
      : "upcoming";

    // 1-based display index calculated in exactly one place
    const displayStepNumber = stepIndex + 1;

    // Click permission: completed steps or current step or allowJumpAhead
    const isClickable = Boolean(onStepClick) && (isCompleted || isCurrent || allowJumpAhead);

    const handleClick = (e: React.MouseEvent<HTMLLIElement>) => {
      onClick?.(e);
      // Prevent jumping ahead if flow is validation-gated
      if (!isClickable && isUpcoming && !allowJumpAhead) {
        return;
      }
      if (onStepClick) {
        onStepClick(stepIndex);
      }
    };

    const statusText = isCompleted
      ? t('completed')
      : isCurrent
      ? t('currentStep')
      : t('upcoming');

    const titlePrefix = title ? `${title}, ` : "";
    const accessibleLabel = `${titlePrefix}${t('stepOf', { step: displayStepNumber, total: totalSteps })} (${statusText})`;

    return (
      <li
        ref={ref}
        aria-current={isCurrent ? "step" : undefined}
        aria-label={accessibleLabel}
        data-state={stepState}
        data-step-index={stepIndex}
        onClick={handleClick}
        tabIndex={isClickable ? 0 : -1}
        onKeyDown={(e) => {
          if (isClickable && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onStepClick?.(stepIndex);
          }
        }}
        className={cn(
          "group relative flex flex-1 items-center gap-3 sm:gap-4 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-lg p-1",
          isClickable ? "cursor-pointer select-none" : "cursor-default",
          isUpcoming && !allowJumpAhead && "opacity-75",
          className
        )}
        {...props}
      >
        {children}
      </li>
    );
  }
);
StepsItem.displayName = "StepsItem";

// ─── Circular Indicator: Steps.Indicator (StepIcon) ──────────────────────────

export interface StepsIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  stepIndex: number;
  /** Custom label / icon inside circle */
  icon?: React.ReactNode;
}

export const StepsIndicator = React.forwardRef<HTMLDivElement, StepsIndicatorProps>(
  ({ stepIndex, icon, className, children, ...props }, ref) => {
    const { activeStep } = useStepsContext();

    const isCompleted = stepIndex < activeStep;
    const isCurrent = stepIndex === activeStep;

    // Single point of 1-based index conversion
    const displayStepNumber = stepIndex + 1;

    return (
      <div
        ref={ref}
        className={cn(
          "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition-all duration-300 shadow-sm",
          // Completed state: checkmark icon, solid primary background
          isCompleted &&
            "border-primary bg-primary text-primary-foreground shadow-primary/20",
          // Current state: active ring, prominent number
          isCurrent &&
            "border-primary bg-background text-primary ring-4 ring-primary/20 dark:ring-primary/30 font-black scale-105",
          // Upcoming state: muted gray circle and text
          !isCompleted &&
            !isCurrent &&
            "border-muted bg-muted/30 text-muted-foreground/60 dark:bg-muted/10",
          className
        )}
        {...props}
      >
        {isCompleted ? (
          <Check className="h-5 w-5 stroke-[3] transition-transform duration-200 animate-in zoom-in-50" aria-hidden="true" />
        ) : (
          icon || children || <span>{displayStepNumber}</span>
        )}
      </div>
    );
  }
);
StepsIndicator.displayName = "StepsIndicator";

// ─── Step Connector / Separator Component: StepConnector ──────────────────────

export interface StepsSeparatorProps extends React.HTMLAttributes<HTMLDivElement> {
  stepIndex: number;
}

export const StepsSeparator = React.forwardRef<HTMLDivElement, StepsSeparatorProps>(
  ({ stepIndex, className, ...props }, ref) => {
    const { activeStep, totalSteps } = useStepsContext();

    // Do not render separator after the last step
    if (stepIndex >= totalSteps - 1) {
      return null;
    }

    // Connector is tinted (filled) IF AND ONLY IF stepIndex < activeStep
    // E.g., line 0 (between 0 & 1) is filled when activeStep >= 1
    // Line 1 (between 1 & 2) is filled when activeStep >= 2
    // Line 2 (between 2 & 3) is MUTED when activeStep = 2
    const isCompletedLine = stepIndex < activeStep;

    return (
      <div
        ref={ref}
        aria-hidden="true"
        className={cn(
          "h-0.5 flex-1 rounded-full transition-colors duration-300 mx-1 sm:mx-2",
          isCompletedLine ? "bg-primary" : "bg-muted/40 dark:bg-muted/20",
          className
        )}
        {...props}
      />
    );
  }
);
StepsSeparator.displayName = "StepsSeparator";

// ─── Stage Text Content / Labels ──────────────────────────────────────────────

export interface StepsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  stepIndex: number;
}

export const StepsContent = React.forwardRef<HTMLDivElement, StepsContentProps>(
  ({ title, description, stepIndex, className, ...props }, ref) => {
    const { activeStep } = useStepsContext();

    const isCompleted = stepIndex < activeStep;
    const isCurrent = stepIndex === activeStep;

    return (
      <div ref={ref} className={cn("hidden sm:flex flex-col min-w-0 text-left", className)} {...props}>
        <span
          className={cn(
            "text-xs font-semibold leading-none transition-colors duration-200 truncate",
            isCurrent && "text-primary font-bold",
            isCompleted && "text-foreground font-medium",
            !isCompleted && !isCurrent && "text-muted-foreground/60"
          )}
        >
          {title}
        </span>
        {description && (
          <span
            className={cn(
              "mt-1 text-[11px] leading-tight transition-colors duration-200 truncate",
              isCurrent && "text-muted-foreground font-normal",
              !isCurrent && "text-muted-foreground/50"
            )}
          >
            {description}
          </span>
        )}
      </div>
    );
  }
);
StepsContent.displayName = "StepsContent";

// ─── Custom Hook for URL State Persistence (Browser Back/Refresh) ───────────

export function useCheckoutStepState(options?: { defaultStep?: number; paramName?: string }) {
  const defaultStep = options?.defaultStep ?? 2;
  const paramName = options?.paramName ?? "step";

  const getInitialStep = (): number => {
    if (typeof window === "undefined") return defaultStep;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get(paramName);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!isNaN(parsed) && parsed >= 0) return parsed;
    }
    return defaultStep;
  };

  const [activeStep, setActiveStepState] = React.useState<number>(getInitialStep);

  const setActiveStep = React.useCallback(
    (step: number | ((prev: number) => number)) => {
      setActiveStepState((prev) => {
        const next = typeof step === "function" ? step(prev) : step;
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.set(paramName, next.toString());
          window.history.pushState({}, "", url.toString());
        }
        return next;
      });
    },
    [paramName]
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get(paramName);
      if (raw !== null) {
        const parsed = parseInt(raw, 10);
        if (!isNaN(parsed) && parsed >= 0) {
          setActiveStepState(parsed);
        }
      } else {
        setActiveStepState(defaultStep);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [paramName, defaultStep]);

  return [activeStep, setActiveStep] as const;
}

// ─── High-Level Pre-configured CheckoutSteps Component ───────────────────────

export const DEFAULT_CHECKOUT_STAGES: StepStage[] = [
  { id: "account", title: "Account", description: "Login or Guest" },
  { id: "shipping", title: "Shipping", description: "Delivery address" },
  { id: "payment", title: "Payment", description: "Cards & Billing" },
  { id: "confirmation", title: "Confirmation", description: "Review & Order" },
];

export interface CheckoutStepsProps {
  /** Zero-based index of active step. Defaults to 2 (Payment). */
  activeStep?: number;
  stages?: StepStage[];
  onStepClick?: (stepIndex: number) => void;
  allowJumpAhead?: boolean;
  className?: string;
}

export function CheckoutSteps({
  activeStep = 2,
  stages = DEFAULT_CHECKOUT_STAGES,
  onStepClick,
  allowJumpAhead = false,
  className,
}: Readonly<CheckoutStepsProps>) {
  return (
    <Steps
      activeStep={activeStep}
      onStepClick={onStepClick}
      allowJumpAhead={allowJumpAhead}
      className={className}
    >
      {stages.map((stage, index) => (
        <React.Fragment key={stage.id}>
          <StepsItem stepIndex={index} title={stage.title}>
            <StepsIndicator stepIndex={index} icon={stage.icon} />
            <StepsContent title={stage.title} description={stage.description} stepIndex={index} />
          </StepsItem>
          <StepsSeparator stepIndex={index} />
        </React.Fragment>
      ))}
    </Steps>
  );
}
