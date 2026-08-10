/**
 * يحفظ سبب فشل آخر محاولة استيراد في `sessionStorage` ليعرضه النظام بعد ذلك.
 *
 * سبب وجوده: المستخدم أبلغ أن الصفحة «تُحمّل» فور الرفع فلا يلحق قراءة رسالة
 * الخطأ. سواء كان مصدر إعادة التحميل هو استرداد chunk قديم، أو خادم التطوير،
 * أو أي شيء آخر — فإن أي رسالة تعيش في ذاكرة React تختفي معها.
 *
 * `sessionStorage` ينجو من إعادة التحميل، والكتابة فيه متزامنة فتتم قبل أن
 * تُفرغ الصفحة. هذا يجعل السبب قابلاً للقراءة دائماً بدل أن يكون على المستخدم
 * أن يلتقطه في اللحظة المناسبة أو يفتح أدوات المطوّر.
 */

const STORAGE_KEY = 'fuel_import_last_error';

export type LastImportError = {
  message: string;
  /** ISO — يُعرض حتى يعرف المستخدم أن الرسالة تخص محاولته الأخيرة لا محاولة قديمة. */
  at: string;
  metric: 'km' | 'fuel';
};

export function recordImportFailure(metric: 'km' | 'fuel', message: string): void {
  try {
    const payload: LastImportError = { message, at: new Date().toISOString(), metric };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // التخزين قد يكون ممنوعاً (تصفح خاص) — الفشل هنا لا يجوز أن يحجب الخطأ الأصلي.
  }
}

export function readImportFailure(): LastImportError | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed && typeof parsed === 'object' &&
      typeof (parsed as LastImportError).message === 'string'
    ) {
      return parsed as LastImportError;
    }
  } catch {
    // محتوى تالف — يُعامل كغياب رسالة.
  }
  return null;
}

export function clearImportFailure(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
