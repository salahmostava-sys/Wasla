import type {
  ViolationNoticeBatchResult,
  ViolationNoticeStatus,
} from '@services/telegramService';
import { tl } from '@app/i18n/literals';

/** Label for every state the server can report a rider in (UI language, via getters). */
export const VIOLATION_NOTICE_STATUS_LABELS: Record<ViolationNoticeStatus, string> = {
  get ready() { return tl('جاهز للإرسال'); },
  get already_sent() { return tl('وصله إشعار اليوم'); },
  get no_unpaid_violations() { return tl('لا مخالفات غير مسددة'); },
  get not_linked() { return tl('غير مربوط بحساب تليجرام'); },
  get notifications_disabled() { return tl('الإشعارات موقوفة له'); },
  get inactive() { return tl('خارج الخدمة'); },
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
      message: tl('تم إرسال إشعار المخالفات غير المسددة إلى {{sent}} مندوب', { sent: result.sent }),
    });
  }

  if (result.failed > 0) {
    notices.push({
      kind: 'failed',
      tone: 'error',
      message: tl('تعذر الإرسال إلى {{failed}} مندوب', { failed: result.failed }),
      description: result.failure_reason ?? undefined,
    });
  }

  if (result.unformatted > 0) {
    notices.push({
      kind: 'unformatted',
      tone: 'warning',
      message: tl('تم الإرسال بدون تنسيق'),
      description: tl('رفض تليجرام تنسيق الرسالة، فأُرسلت كنص عادي. راجع الملاحظة المكتوبة.'),
    });
  }

  if (result.already_sent > 0) {
    notices.push({
      kind: 'already_sent',
      tone: 'warning',
      message: tl('{{already_sent}} مندوب وصله إشعار بتاريخ {{date}} بالفعل', { already_sent: result.already_sent, date: result.date }),
      description: tl('لم يُرسل مرة ثانية. لو تغيّرت المخالفات أو الملاحظة، أعد الإرسال.'),
    });
  }

  const skippedCount = Object.values(result.skipped)
    .reduce((sum, count) => sum + (count ?? 0), 0) + result.unknown;
  if (skippedCount > 0) {
    const parts = [skipBreakdown(result.skipped)];
    if (result.unknown > 0) parts.push(tl('{{unknown}}: غير موجود في سجل الموظفين', { unknown: result.unknown }));
    notices.push({
      kind: 'skipped',
      tone: 'warning',
      message: tl('تم تخطي {{skippedCount}} من {{requested}} مندوب', { skippedCount, requested: result.requested }),
      description: parts.filter(Boolean).join(' · '),
    });
  }

  if (notices.length === 0) {
    notices.push({
      kind: 'nothing',
      tone: 'warning',
      message: tl('لم يتم إرسال أي إشعار'),
      description: tl('لم يُرسل لأي من الـ {{requested}} مندوب، ولم يُبلّغ السيرفر بسبب. راجع إعدادات تليجرام.', { requested: result.requested }),
    });
  }

  return notices;
}
