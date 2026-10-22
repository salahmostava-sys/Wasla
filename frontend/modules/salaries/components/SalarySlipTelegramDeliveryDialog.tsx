import { useEffect, useState } from 'react';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { useLanguage } from '@app/providers/LanguageContext';
import { getSalarySlipDeliveryLog, type SalarySlipDeliveryLogRow } from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';
import { ARABIC_LOCALE } from '@shared/lib/formatters';

export function SalarySlipTelegramDeliveryDialog({
  employeeId,
  employeeName,
  monthYear,
  onClose,
}: Readonly<{
  employeeId: string;
  employeeName: string;
  monthYear: string;
  onClose: () => void;
}>) {
  const { t } = useTranslation();
  const { lang, isRTL } = useLanguage();
  const [rows, setRows] = useState<SalarySlipDeliveryLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getSalarySlipDeliveryLog({ employeeId, monthYear })
      .then((result) => { if (active) setRows(result); })
      .catch((reason) => { if (active) setError(getErrorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [employeeId, monthYear]);

  const formatDate = (value: string) => new Date(value).toLocaleString(lang === 'ar' ? ARABIC_LOCALE : 'en-GB');
  const statusKey = (status: SalarySlipDeliveryLogRow['status']) => ({
    pending: 'salarySlipTelegramSending', sent: 'salarySlipTelegramSent',
    failed: 'salarySlipTelegramFailed', superseded: 'telegramStatusCancelled',
  } as const)[status];

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-lg"><DialogHeader><DialogTitle>{t('salarySlipDeliveryHistoryTitle')} — {employeeName}</DialogTitle><DialogDescription>{t('salarySlipDeliveryHistoryDescription')}</DialogDescription></DialogHeader>
    {loading && <SkeletonPage label={t('salarySlipDeliveryHistoryLoading')} variant="section" className="px-0" />}
    {!loading && error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
    {!loading && !error && rows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{t('salarySlipDeliveryHistoryEmpty')}</p>}
    {!loading && !error && rows.length > 0 && <ol className="max-h-[55vh] space-y-2 overflow-y-auto">{rows.map((row, index) => <li key={row.id} className="rounded-lg border p-3 text-sm"><div className="flex items-center justify-between gap-3"><strong>{t('salarySlipDeliveryAttempt', { number: rows.length - index })}</strong><span>{t(statusKey(row.status))}</span></div><p className="mt-1 text-xs text-muted-foreground">{t('salarySlipDeliveryCreated', { date: formatDate(row.created_at) })}</p>{row.sent_at && <p className="text-xs text-muted-foreground">{t('salarySlipDeliverySentAt', { date: formatDate(row.sent_at) })}</p>}{row.error_code && <p className="text-xs text-destructive">{t('telegramDeliveryFailureDetails')}</p>}</li>)}</ol>}
  </DialogContent></Dialog>;
}
