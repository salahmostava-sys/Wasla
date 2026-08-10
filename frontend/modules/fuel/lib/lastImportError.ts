/**
 * يحفظ سبب فشل آخر عملية ملفات في `sessionStorage` ليعرضه النظام بعد ذلك.
 *
 * سبب وجوده: المستخدم أبلغ أن الصفحة «تُحمّل» فور الرفع فلا يلحق قراءة رسالة
 * الخطأ. سواء كان مصدر إعادة التحميل هو استرداد chunk قديم، أو خادم التطوير،
 * أو أي شيء آخر — فإن أي رسالة تعيش في ذاكرة React تختفي معها.
 *
 * `sessionStorage` ينجو من إعادة التحميل، والكتابة فيه متزامنة فتتم قبل أن
 * تُفرغ الصفحة. هذا يجعل السبب قابلاً للقراءة دائماً بدل أن يكون على المستخدم
 * أن يلتقطه في اللحظة المناسبة أو يفتح أدوات المطوّر.
 *
 * التصدير يشترك في نفس المشكلة حرفياً: مكتبة exceljs تُحمَّل باستيراد ديناميكي،
 * وفشله يُطلق `vite:preloadError` الذي يعيد تحميل الصفحة — فتومض الرسالة الحمراء
 * وتختفي. لذلك صار لكل عملية مفتاحها الخاص بدل مفتاح واحد للاستيراد.
 */

export type FuelFailureScope = 'import' | 'export';

const STORAGE_KEYS: Record<FuelFailureScope, string> = {
  import: 'fuel_import_last_error',
  export: 'fuel_export_last_error',
};

export type LastFuelFailure = {
  message: string;
  /** ISO — يُعرض حتى يعرف المستخدم أن الرسالة تخص محاولته الأخيرة لا محاولة قديمة. */
  at: string;
  /** المقياس للاستيراد؛ غير مستخدم للتصدير. */
  metric?: 'km' | 'fuel';
  /**
   * صحيح حين كان السبب فشل تحميل ملف من ملفات التطبيق (نشر نسخة جديدة عادةً).
   * حينها تكون إعادة التحميل التي وقعت هي العلاج بالفعل، والمطلوب من المستخدم
   * إعادة المحاولة فقط — لا تصحيح أي شيء.
   */
  staleVersion?: boolean;
};

export function recordFuelFailure(
  scope: FuelFailureScope,
  message: string,
  extra: Pick<LastFuelFailure, 'metric' | 'staleVersion'> = {},
): void {
  try {
    const payload: LastFuelFailure = { message, at: new Date().toISOString(), ...extra };
    sessionStorage.setItem(STORAGE_KEYS[scope], JSON.stringify(payload));
  } catch {
    // التخزين قد يكون ممنوعاً (تصفح خاص) — الفشل هنا لا يجوز أن يحجب الخطأ الأصلي.
  }
}

export function readFuelFailure(scope: FuelFailureScope): LastFuelFailure | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS[scope]);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed && typeof parsed === 'object' &&
      typeof (parsed as LastFuelFailure).message === 'string'
    ) {
      return parsed as LastFuelFailure;
    }
  } catch {
    // محتوى تالف — يُعامل كغياب رسالة.
  }
  return null;
}

export function clearFuelFailure(scope: FuelFailureScope): void {
  try {
    sessionStorage.removeItem(STORAGE_KEYS[scope]);
  } catch {
    /* ignore */
  }
}

/* ─── Import-scoped aliases, kept because the import dialog reads like prose with them ─── */

export type LastImportError = LastFuelFailure;

export const recordImportFailure = (metric: 'km' | 'fuel', message: string): void =>
  recordFuelFailure('import', message, { metric });

export const readImportFailure = (): LastFuelFailure | null => readFuelFailure('import');

export const clearImportFailure = (): void => clearFuelFailure('import');
