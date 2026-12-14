import { logError } from '@shared/lib/logger';
import { tl } from '@app/i18n/literals';

export class ServiceError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "ServiceError";
    this.cause = cause;
  }
}

function readErrorStringProp(obj: object, key: "message" | "error"): string | null {
  if (!(key in obj)) return null;
  const v = (obj as Record<string, unknown>)[key];
  return typeof v === "string" && v ? v : null;
}

function sanitizePostgresMessage(rawMessage: string): string {
  if (!rawMessage) return rawMessage;
  
  const lowerMsg = rawMessage.toLowerCase();
  
  if (lowerMsg.includes('operator does not exist')) {
    return tl('تعذر معالجة البيانات بسبب عدم توافق في أنواع الحقول.');
  }
  if (lowerMsg.includes('permission denied')) {
    return tl('عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.');
  }
  if (lowerMsg.includes('violates foreign key constraint') || lowerMsg.includes('foreign key constraint')) {
    return tl('لا يمكن إتمام العملية لارتباط هذا السجل ببيانات أخرى في النظام.');
  }
  if (lowerMsg.includes('violates unique constraint') || lowerMsg.includes('duplicate key')) {
    return tl('هذا السجل موجود مسبقاً.');
  }
  if (lowerMsg.includes('vehicle already has a custodian during this period')) {
    return tl('لا يمكن تسليم المركبة لأنها مسلّمة حالياً لمندوب أو لجهة إيجار. سجّل الإعادة أولاً ثم حاول مرة أخرى.');
  }
  if (lowerMsg.includes('replacing salary scheme tiers requires salary scheme delete permission')) {
    return tl('تعديل شرائح المخطط يتطلب صلاحية حذف مخططات الرواتب. لم يتم حفظ أي تغيير.');
  }
  if (lowerMsg.includes('cannot assign salary scheme to the requested app')) {
    return tl('تعذّر ربط المخطط بالمنصة المحددة، لم يتم حفظ المخطط.');
  }
  if (lowerMsg.includes('replacing maintenance parts requires maintenance delete permission')) {
    return tl('تغيير قطع الغيار يتطلب صلاحية حذف في الصيانة. لم يتم حفظ أي تغيير.');
  }
  if (lowerMsg.includes('this shift month is locked')) {
    return tl('هذا الشهر مقفل، لا يمكن تعديل الورديات. افتح الشهر أولاً ثم حاول مرة أخرى.');
  }
  if (lowerMsg.includes('the same part cannot be listed with different unit costs')) {
    return tl('لا يمكن إدراج نفس القطعة أكثر من مرة بتكلفة مختلفة. وحّد التكلفة أو ادمج الكميات.');
  }
  if (lowerMsg.includes('timeout') || lowerMsg.includes('statement timeout')) {
    return tl('انتهى وقت الاتصال بالخادم، يرجى المحاولة لاحقاً.');
  }
  
  return rawMessage;
}

function resolveEdgeFunctionMessage(rawMessage: string, errorObj: object): string {
  if (!rawMessage.includes("Edge Function returned a non-2xx status code")) {
    return rawMessage;
  }
  const ctx = "context" in errorObj ? (errorObj as { context?: unknown }).context : undefined;
  if (!ctx || typeof ctx !== "object") return rawMessage;
  const fromErr = readErrorStringProp(ctx, "error");
  if (fromErr) return fromErr;
  const fromMsg = readErrorStringProp(ctx, "message");
  return fromMsg ?? rawMessage;
}

/** Wraps Supabase or unknown errors as {@link ServiceError} for consistent service-layer throws. */
export function toServiceError(error: unknown, context?: string): ServiceError {
  if (error instanceof ServiceError) return error;
  if (error) {
    logError('[serviceError] toServiceError', error, { meta: { context } });
  }
  let message: string;
  const raw =
    error && typeof error === "object"
      ? readErrorStringProp(error, "message")
      : null;
  if (raw) {
    message = resolveEdgeFunctionMessage(raw, error as object);
    message = sanitizePostgresMessage(message);
  } else if (context) {
    message = `Service failure: ${context}`;
  } else {
    message = "Service failure";
  }
  return new ServiceError(message, error);
}

export const throwIfError = (error: unknown, context: string): void => {
  if (!error) return;
  throw toServiceError(error, context);
};

/**
 * Central handler for Supabase client `error` (and other service-layer failures).
 * Use after `const { data, error } = await ...` (or `res.error`):
 * `if (error) handleSupabaseError(error, 'serviceName.action')`
 */
export function handleSupabaseError(error: unknown, context: string): never {
  throw toServiceError(error, context);
}

/**
 * Converts unknown runtime errors to user-facing message safely.
 * Use in UI catch blocks to avoid repetitive instanceof checks.
 */
export function getErrorMessage(error: unknown, fallback = tl('حدث خطأ غير متوقع')): string {
  if (error instanceof ServiceError && error.message) return error.message;
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}
