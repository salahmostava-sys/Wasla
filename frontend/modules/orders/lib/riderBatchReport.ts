import type { RiderBatchResult, RiderSkipReason } from '@services/telegramService';
import { tl } from '@app/i18n/literals';

/** Arabic for each reason the server can hold a rider back for. */
export const RIDER_SKIP_LABELS: Record<RiderSkipReason, string> = {
  get not_linked() { return tl('غير مربوط بحساب تليجرام'); },
  get notifications_disabled() { return tl('الإشعارات موقوفة له'); },
  get inactive() { return tl('خارج الخدمة'); },
  get sponsorship_excluded() { return tl('هارب أو منتهية خدمته'); },
  get warehouse_role() { return tl('موظف مخزن'); },
  get no_target() { return tl('لا يوجد تارجت محدد لمنصته هذا الشهر'); },
  get unknown_reason() { return tl('سبب غير معروف — راجع سجل السيرفر'); },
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
      message: tl('تم إرسال إشعارات التليجرام لـ {{sent}} مندوب — أرقام يوم {{date}}', { sent: result.sent, date: result.date }),
    });
  }

  if (result.failed > 0) {
    notices.push({
      kind: 'failed',
      tone: 'error',
      message: tl('تعذر إرسال الإشعارات ({{failed}} فشل)', { failed: result.failed }),
      description: result.failure_reason ?? undefined,
    });
  }

  if (result.unformatted > 0) {
    notices.push({
      kind: 'unformatted',
      tone: 'warning',
      message: tl('تم الإرسال بدون تنسيق'),
      description: tl('قالب الرسالة فيه علامات * أو _ غير متوازنة. صححه من الإعدادات ← تليجرام.'),
    });
  }

  if (result.already_sent > 0) {
    notices.push({
      kind: 'already_sent',
      tone: 'warning',
      message: tl('{{already_sent}} مندوب وصلته رسالة يوم {{date}} بالفعل', { already_sent: result.already_sent, date: result.date }),
      description: tl('لم يتم الإرسال مرة تانية. لو الأرقام اتصححت، أعد الإرسال.'),
    });
  }

  const skippedCount = totalSkipped(result.skipped) + result.unknown;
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
