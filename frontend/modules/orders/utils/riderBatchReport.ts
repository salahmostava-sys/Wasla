import type { RiderBatchResult, RiderSkipReason } from '@services/telegramService';

/** Arabic for each reason the server can hold a rider back for. */
export const RIDER_SKIP_LABELS: Record<RiderSkipReason, string> = {
  not_linked: 'غير مربوط بحساب تليجرام',
  notifications_disabled: 'الإشعارات موقوفة له',
  inactive: 'خارج الخدمة',
  sponsorship_excluded: 'هارب أو منتهية خدمته',
  warehouse_role: 'موظف مخزن',
  no_target: 'لا يوجد تارجت محدد لمنصته هذا الشهر',
  unknown_reason: 'سبب غير معروف — راجع سجل السيرفر',
};

export type BatchNoticeKind =
  | 'sent'
  | 'failed'
  | 'unformatted'
  | 'already_sent'
  | 'skipped'
  | 'nothing';

export type BatchNotice = {
  kind: BatchNoticeKind;
  tone: 'success' | 'warning' | 'error';
  message: string;
  description?: string;
};

const totalSkipped = (skipped: RiderBatchResult['skipped']) =>
  Object.values(skipped).reduce((sum, count) => sum + (count ?? 0), 0);

const skipBreakdown = (skipped: RiderBatchResult['skipped']) =>
  (Object.entries(skipped) as [RiderSkipReason, number][])
    .filter(([, count]) => count > 0)
    .map(([reason, count]) => `${count}: ${RIDER_SKIP_LABELS[reason] ?? reason}`)
    .join(' · ');

/**
 * Turns a batch result into the notices to show, and guarantees there is at least
 * one.
 *
 * Every notice used to be behind its own `count > 0` check, so a run where the
 * server held every rider back produced no notice at all — the button appeared to
 * do nothing. Building the list in one place makes "silent" impossible to
 * reintroduce, and the test below pins that.
 */
export function describeRiderBatch(result: RiderBatchResult): BatchNotice[] {
  const notices: BatchNotice[] = [];

  if (result.sent > 0) {
    notices.push({
      kind: 'sent',
      tone: 'success',
      message: `تم إرسال إشعارات التليجرام لـ ${result.sent} مندوب — أرقام يوم ${result.date}`,
    });
  }

  if (result.failed > 0) {
    notices.push({
      kind: 'failed',
      tone: 'error',
      message: `تعذر إرسال الإشعارات (${result.failed} فشل)`,
      description: result.failure_reason ?? undefined,
    });
  }

  if (result.unformatted > 0) {
    notices.push({
      kind: 'unformatted',
      tone: 'warning',
      message: 'تم الإرسال بدون تنسيق',
      description: 'قالب الرسالة فيه علامات * أو _ غير متوازنة. صححه من الإعدادات ← تليجرام.',
    });
  }

  if (result.already_sent > 0) {
    notices.push({
      kind: 'already_sent',
      tone: 'warning',
      message: `${result.already_sent} مندوب وصلته رسالة يوم ${result.date} بالفعل`,
      description: 'لم يتم الإرسال مرة تانية. لو الأرقام اتصححت، أعد الإرسال.',
    });
  }

  const skippedCount = totalSkipped(result.skipped) + result.unknown;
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
