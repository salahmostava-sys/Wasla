import toastHot, { Toaster as ToastRegion, type ToastPosition } from "react-hot-toast";
import { TriangleAlert } from "lucide-react";
import i18n from "@app/i18n";
import { translateLiteral } from "@app/i18n/literals";

/**
 * The app's toast surface — and the one UI concern still backed by something other
 * than HeroUI.
 *
 * ── Why not HeroUI ───────────────────────────────────────────────────────────
 * HeroUI ships a toast, but `@heroui/react` exposes only three things for it:
 * `ToastProvider`, `addToast` and `closeAll`. `addToast` returns `void` — it drops
 * the queue key its own internals generate — and there is no `close(key)`. So from
 * the import surface this app is allowed to use, a toast cannot be addressed once
 * shown.
 *
 * Three behaviours here depend on exactly that:
 *
 *  - the undo flow shows `جاري التراجع...` as a loading toast and then *replaces* it
 *    in place with the success or failure result (`{ id }`);
 *  - the session-timeout warning is dismissed by id when another tab reports
 *    activity, so a stale countdown does not linger;
 *  - the undo toast's own button dismisses the toast it sits in.
 *
 * `closeAll()` is the only dismissal HeroUI offers and it is far too blunt — it would
 * clear unrelated toasts. Reaching `getToastQueue()` out of `@heroui/toast` would
 * work, but it is not re-exported from `@heroui/react` and it means depending on
 * react-stately queue internals, which is the kind of thing that breaks silently on
 * upgrade. Trading three working behaviours for nominal single-library purity is a
 * bad deal, so react-hot-toast stays as the *implementation*.
 *
 * ── What does hold ───────────────────────────────────────────────────────────
 * What matters is that there is exactly one *surface*: everything the app needs is
 * here, all 36 call sites import from this file, and `eslint.config.js` refuses
 * `react-hot-toast` anywhere outside `shared/components/ui` — the same rule shape
 * that keeps HeroUI itself behind this layer. See docs/UI_STANDARDS.md §3.
 */

export type ToastId = string;

export type AppToastOptions = {
  description?: string;
  action?: { label: string; onClick: () => void };
  duration?: number;
  /** Reuse an existing toast's id to replace it in place rather than stacking a new one. */
  id?: ToastId;
  position?: ToastPosition;
  style?: React.CSSProperties;
};

const POSITION: ToastPosition = "top-center";

/**
 * Toast copy is often Arabic written inline at the call site (or a shared constant such
 * as TOAST_ERROR_GENERIC). Every string passes through the literal catalog here, so a
 * toast follows the UI language without each of the ~36 call sites wrapping its text.
 * Text that is not in the catalog — an English server message, say — passes unchanged.
 */
const localize = (text: string): string => translateLiteral(i18n.language, text);

function formatBody(message: string, description?: string): string {
  const title = localize(message);
  return description ? `${title}\n${localize(description)}` : title;
}

/** The options every variant forwards, so `id` and `position` behave the same everywhere. */
function baseOptions(options: AppToastOptions | undefined, fallbackDuration: number) {
  return {
    duration: options?.duration ?? fallbackDuration,
    position: options?.position ?? POSITION,
    id: options?.id,
  };
}

/**
 * A toast carrying a follow-up action. Shared by the error, warning and message
 * variants so an offer like "resend" or "undo" can sit in the message that prompted
 * it, instead of needing a permanent button in the toolbar.
 */
function toastWithAction(
  message: string,
  { description, action, duration, id, position }: AppToastOptions & { action: NonNullable<AppToastOptions["action"]> },
) {
  return toastHot.custom(
    (t) => (
      <div
        dir={i18n.dir()}
        className="border border-border bg-card px-4 py-3 shadow-card text-sm text-foreground max-w-md rounded-lg"
      >
        <p className="font-medium">{localize(message)}</p>
        {description ? <p className="mt-1 text-muted-foreground text-xs leading-relaxed">{localize(description)}</p> : null}
        <button
          type="button"
          className="mt-2 min-h-11 text-sm font-medium text-primary hover:underline"
          onClick={() => {
            action.onClick();
            toastHot.dismiss(t.id);
          }}
        >
          {localize(action.label)}
        </button>
      </div>
    ),
    { duration: duration ?? 10_000, position: position ?? POSITION, id },
  );
}

function toastError(message: string, options?: AppToastOptions) {
  if (options?.action) return toastWithAction(message, { ...options, action: options.action });
  return toastHot.error(formatBody(message, options?.description), {
    ...baseOptions(options, 4000),
    style: {
      background: "hsl(var(--destructive))",
      color: "hsl(var(--destructive-foreground))",
      ...options?.style,
    },
  });
}

function toastSuccess(message: string, options?: AppToastOptions) {
  return toastHot.success(formatBody(message, options?.description), {
    ...baseOptions(options, 4000),
    style: {
      // DESIGN.md: text on a success fill is dark, not white.
      background: "hsl(var(--success))",
      color: "hsl(var(--success-foreground))",
      ...options?.style,
    },
  });
}

function toastWarning(message: string, options?: AppToastOptions) {
  if (options?.action) return toastWithAction(message, { ...options, action: options.action });
  return toastHot(formatBody(message, options?.description), {
    ...baseOptions(options, 4000),
    icon: <TriangleAlert size={18} className="text-warning" aria-hidden />,
    style: options?.style,
  });
}

/**
 * A neutral toast — no colour, no icon. Used for the session-timeout warning and for
 * the undo offer, neither of which is a success or a failure.
 */
function toastMessage(message: string, options?: AppToastOptions) {
  if (options?.action) return toastWithAction(message, { ...options, action: options.action });
  return toastHot(formatBody(message, options?.description), { ...baseOptions(options, 4000), style: options?.style });
}

function toastLoading(message: string, options?: AppToastOptions) {
  return toastHot.loading(localize(message), baseOptions(options, Number.POSITIVE_INFINITY));
}

export const toast = {
  success: toastSuccess,
  error: toastError,
  warning: toastWarning,
  message: toastMessage,
  loading: toastLoading,
  dismiss: toastHot.dismiss,
  promise: toastHot.promise,
};

/**
 * Where toasts render. Re-exported so `App.tsx` mounts it from here rather than
 * importing the toast library itself — that import is what the ESLint guard refuses
 * outside this folder, and there is no reason for the composition root to be an
 * exception.
 */
export const Toaster = () => <ToastRegion position={POSITION} />;
