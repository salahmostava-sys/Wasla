import type {
  ViolationNoticeBatchResult,
  ViolationNoticeStatus,
} from '@services/telegramService';

/** Arabic for every state the server can report a rider in. */
export const VIOLATION_NOTICE_STATUS_LABELS: Record<ViolationNoticeStatus, string> = {
  ready: 'جاهز للإرسال',
  already_sent: 'وصله إشعار اليوم',
  no_unpaid_violations: 'لا مخالفات غير مسددة',
  not_linked: 'غير مربوط بحساب تليجرام',
  notifications_disabled: 'الإشعارات موقوفة له',
  inactive: 'خارج الخدمة',
};

export type NoticeTone = 'success' | 'warning' | 'error';

export type NoticeReportItem = {
  kind: 'sent' | 'failed' | 'unformatted' | 'already_sent' | 'skipped' | 'nothing';
  tone: NoticeTone;
  message: string;
  description?: string;
};

type SkipReason = keyof ViolationNoticeBatchResult['skipped'];

const skipBreakdown = (skipped: ViolationNoticeBatchResult['skipped']) =>
  (Object.entries(skipped) as [SkipReason, number][])
    .filter(([, count]) => count > 0)
    .map(([reason, count]) => `${count}: ${VIOLATION_NOTICE_STATUS_LABELS[reason] ?? reason}`)
    .join(' · ');

/**
 * Turns a send result into the notices to show, and guarantees there is at least
 * one — a run where the server held every rider back must still say so, rather
 * than leaving the button looking like it did nothing.
 */
export function describeViolationNoticeBatch(
  result: ViolationNoticeBatchResult,
): NoticeReportItem[] {
  const notices: NoticeReportItem[] = [];

  if (result.sent > 0) {
    notices.push({
      kind: 'sent',
      tone: 'success',
      message: `تم إرسال إشعار المخالفات غير المسددة إلى ${result.sent} مندوب`,
    });
  }

  if (result.failed > 0) {
    notices.push({
      kind: 'failed',
      tone: 'error',
      message: `تعذر الإرسال إلى ${result.failed} مندوب`,
      description: result.failure_reason ?? undefined,
    });
  }

  if (result.unformatted > 0) {
    notices.push({
      kind: 'unformatted',
      tone: 'warning',
      message: 'تم الإرسال بدون تنسيق',
      description: 'رفض تليجرام تنسيق الرسالة، فأُرسلت كنص عادي. راجع الملاحظة المكتوبة.',
    });
  }

  if (result.already_sent > 0) {
    notices.push({
      kind: 'already_sent',
      tone: 'warning',
      message: `${result.already_sent} مندوب وصله إشعار بتاريخ ${result.date} بالفعل`,
      description: 'لم يُرسل مرة ثانية. لو تغيّرت المخالفات أو الملاحظة، أعد الإرسال.',
    });
  }

  const skippedCount = Object.values(result.skipped)
    .reduce((sum, count) => sum + (count ?? 0), 0) + result.unknown;
  if (skippedCount > 0) {
    const parts = [skipBreakdown(result.skipped)];
    if (result.unknown > 0) parts.push(`${result.unknown}: غير موجود في سجل الموظفين`);
    notices.push({
      kind: 'skipped',
      tone: 'warning',
      message: `تم تخطي ${skippedCount} من ${result.requested} مندوب`,
      description: parts.filter(Boolean).join(' · '),
    });
  }

  if (notices.length === 0) {
    notices.push({
      kind: 'nothing',
      tone: 'warning',
      message: 'لم يتم إرسال أي إشعار',
      description: `لم يُرسل لأي من الـ ${result.requested} مندوب، ولم يُبلّغ السيرفر بسبب. راجع إعدادات تليجرام.`,
    });
  }

  return notices;
}
