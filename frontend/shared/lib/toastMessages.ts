import { tlKey } from '@app/i18n/literals';

/**
 * Unified copy for global toasts (CRUD + status). Written in Arabic and marked with
 * `tlKey`: the toast surface translates every message through the literal catalog.
 */
export const TOAST_SUCCESS_ADD = tlKey('تمت الإضافة بنجاح');
export const TOAST_SUCCESS_EDIT = tlKey('تم التعديل بنجاح');
export const TOAST_SUCCESS_ACTION = tlKey('تم الإجراء بنجاح');
/** Generic success after an async action (e.g. save). */
export const TOAST_SUCCESS_OPERATION = tlKey('تمت العملية بنجاح');
export const TOAST_ERROR_GENERIC = tlKey('حدث خطأ، يرجى المحاولة مرة أخرى');
export const TOAST_ERROR_GENERIC_EN = 'Something went wrong, please try again';
export const TOAST_SUCCESS_DEFAULT = tlKey('تم بنجاح');
export const TOAST_SUCCESS_DEFAULT_EN = 'Done';
// ─── Session Management ──────────────────────────────────────────────────────
/** Warning shown 1 minute before automatic logout. */
export const TOAST_SESSION_WARNING = tlKey('ستنتهي جلستك خلال دقيقة واحدة بسبب عدم النشاط');
/** Shown after the user is auto-logged-out due to inactivity. */
export const TOAST_SESSION_EXPIRED = tlKey('تم تسجيل الخروج تلقائياً بسبب عدم النشاط');
