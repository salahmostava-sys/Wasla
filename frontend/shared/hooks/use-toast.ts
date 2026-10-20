import * as React from "react";
import { toast as sonnerToast } from "@shared/components/ui/sonner";
import i18n from "@app/i18n";
import {
  TOAST_ERROR_GENERIC,
  TOAST_ERROR_GENERIC_EN,
  TOAST_SUCCESS_DEFAULT,
  TOAST_SUCCESS_DEFAULT_EN,
} from "@shared/lib/toastMessages";

function nodeToText(node: React.ReactNode): string | undefined {
  if (node === null || node === false) return undefined;
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    const parts = node.map(nodeToText).filter(Boolean);
    return parts.length ? parts.join(" ") : undefined;
  }
  if (React.isValidElement(node) && node.props && typeof (node.props as { children?: unknown }).children === "string") {
    return String((node.props as { children: string }).children);
  }
  return undefined;
}

export type LegacyToastInput = {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /**
   * `destructive` = failure, `warning` = partial success or a blocked action the
   * user can fix, `info` = neutral notice. Omitted means success.
   */
  variant?: "default" | "success" | "destructive" | "warning" | "info";
};

const isEnglish = () => (i18n.resolvedLanguage ?? i18n.language ?? "ar").startsWith("en");

/**
 * Legacy adapter: maps Radix-style `{ title, description, variant }` to Sonner.
 * Prefer `import { toast } from "@shared/components/ui/sonner"` with toast.success / toast.error directly.
 *
 * The title is always what the user reads first. It used to be replaced by a
 * generic "حدث خطأ، يرجى المحاولة مرة أخرى" for every error, so a specific
 * message such as "تم التحويل مسبقاً" surfaced as "an error occurred, try again".
 */
function toast(props: LegacyToastInput) {
  const titleStr = nodeToText(props.title);
  const descStr = nodeToText(props.description);
  const options = descStr ? { description: descStr } : undefined;

  switch (props.variant) {
    case "destructive":
      sonnerToast.error(titleStr ?? (isEnglish() ? TOAST_ERROR_GENERIC_EN : TOAST_ERROR_GENERIC), options);
      break;
    case "warning":
      sonnerToast.warning(titleStr ?? descStr ?? "", titleStr ? options : undefined);
      break;
    case "info":
      sonnerToast.message(titleStr ?? descStr ?? "", titleStr ? options : undefined);
      break;
    default:
      sonnerToast.success(titleStr || (isEnglish() ? TOAST_SUCCESS_DEFAULT_EN : TOAST_SUCCESS_DEFAULT), options);
  }
  return {
    id: "sonner",
    dismiss: () => sonnerToast.dismiss(),
    update: () => {},
  };
}

function useToast() {
  return {
    toasts: [] as { id: string; title?: React.ReactNode; description?: React.ReactNode; variant?: LegacyToastInput["variant"] }[],
    toast,
    dismiss: (toastId?: string) => sonnerToast.dismiss(toastId),
  };
}

export { useToast, toast };
