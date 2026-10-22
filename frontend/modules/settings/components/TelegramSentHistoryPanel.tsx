import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { useLanguage } from '@app/providers/LanguageContext';
import { getErrorMessage } from '@services/serviceError';
import {
  getTelegramDeliveryDetails,
  getTelegramDeliveryHistory,
  retryTelegramDelivery,
  type TelegramDeliveryAttempt,
  type TelegramDeliveryHistory,
  type TelegramDeliveryRow,
  type TelegramDeliveryStatus,
} from '@services/telegramService';
import { ARABIC_LOCALE } from '@shared/lib/formatters';

const BOX = 'rounded-xl border border-border bg-card p-4 shadow-sm';
const PAGE_SIZE = 25;

const ROLE_KEYS = {
  rider: 'telegramRoleRider', operations: 'telegramRoleOperations', executive: 'telegramRoleExecutive',
} as const;
const STATUS_KEYS: Record<TelegramDeliveryStatus, string> = {
  queued: 'telegramStatusQueued', sending: 'telegramStatusSending', sent: 'telegramStatusSent',
  failed: 'telegramStatusFailed', cancelled: 'telegramStatusCancelled', skipped: 'telegramStatusSkipped',
};
const SOURCE_KEYS: Record<string, string> = {
  test: 'telegramSourceTest', operations_alert: 'telegramSourceOperationsAlert',
  executive_summary: 'telegramSourceExecutiveSummary', campaign: 'telegramSourceCampaign',
  salary_slip: 'telegramSourceSalarySlip', generic: 'telegramSourceGeneric',
};
const LANGUAGE_KEYS = {
  ar: 'telegramLanguageArabic', en: 'telegramLanguageEnglish', bilingual: 'telegramLanguageBilingualLabel',
} as const;

interface HistoryFilters {
  role: string;
  status: string;
  category: string;
  locale: string;
  employee: string;
  campaign: string;
  salary: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: HistoryFilters = {
  role: '', status: '', category: '', locale: '', employee: '', campaign: '', salary: '', from: '', to: '',
};

function HistoryFilterFields({ filters, setFilters }: Readonly<{
  filters: HistoryFilters;
  setFilters: React.Dispatch<React.SetStateAction<HistoryFilters>>;
}>) {
  const { t } = useTranslation();
  const set = (field: keyof HistoryFilters, value: string) => setFilters((current) => ({ ...current, [field]: value }));
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Select value={filters.role || 'all'} onValueChange={(value) => set('role', value === 'all' ? '' : value)}>
          <SelectTrigger className="h-9 w-36 text-xs" aria-label={t('telegramBotFilter')}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{t('telegramAllBots')}</SelectItem>{Object.entries(ROLE_KEYS).map(([value, key]) => <SelectItem key={value} value={value}>{t(key)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filters.status || 'all'} onValueChange={(value) => set('status', value === 'all' ? '' : value)}>
          <SelectTrigger className="h-9 w-36 text-xs" aria-label={t('telegramStatusFilter')}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{t('telegramAllStatuses')}</SelectItem>{Object.entries(STATUS_KEYS).map(([value, key]) => <SelectItem key={value} value={value}>{t(key)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Input aria-label={t('telegramMessageType')} value={filters.category} onChange={(event) => set('category', event.target.value)} placeholder={t('telegramMessageType')} />
        <Select value={filters.locale || 'all'} onValueChange={(value) => set('locale', value === 'all' ? '' : value)}>
          <SelectTrigger aria-label={t('telegramLanguageFilter')}><SelectValue placeholder={t('telegramLanguageLabel')} /></SelectTrigger>
          <SelectContent><SelectItem value="all">{t('telegramAllLanguages')}</SelectItem>{Object.entries(LANGUAGE_KEYS).map(([value, key]) => <SelectItem key={value} value={value}>{t(key)}</SelectItem>)}</SelectContent>
        </Select>
        <Input aria-label={t('telegramRecipientId')} value={filters.employee} onChange={(event) => set('employee', event.target.value)} placeholder={t('telegramRecipientId')} />
        <Input aria-label={t('telegramCampaignId')} value={filters.campaign} onChange={(event) => set('campaign', event.target.value)} placeholder={t('telegramCampaignId')} />
        <Input aria-label={t('telegramSalaryDeliveryId')} value={filters.salary} onChange={(event) => set('salary', event.target.value)} placeholder={t('telegramSalaryDeliveryId')} />
        <Input type="date" aria-label={t('telegramFromDate')} value={filters.from} onChange={(event) => set('from', event.target.value)} />
        <Input type="date" aria-label={t('telegramToDate')} value={filters.to} onChange={(event) => set('to', event.target.value)} />
      </div>
    </>
  );
}

export function TelegramSentHistoryPanel({ canEdit }: Readonly<{ canEdit: boolean }>) {
  const { t } = useTranslation();
  const { lang, isRTL } = useLanguage();
  const { toast } = useToast();
  const [history, setHistory] = useState<TelegramDeliveryHistory>({ rows: [], page: 1, page_size: PAGE_SIZE, total: 0 });
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<HistoryFilters>(EMPTY_FILTERS);
  const [details, setDetails] = useState<{ delivery: TelegramDeliveryRow; attempts: TelegramDeliveryAttempt[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const latestRequest = useRef(0);

  const requestFilters = useMemo(() => ({
    ...(appliedFilters.role ? { bot_role: appliedFilters.role as TelegramDeliveryRow['bot_role'] } : {}),
    ...(appliedFilters.status ? { status: appliedFilters.status as TelegramDeliveryStatus } : {}),
    ...(appliedFilters.category ? { category: appliedFilters.category } : {}),
    ...(appliedFilters.locale ? { locale: appliedFilters.locale as TelegramDeliveryRow['locale'] } : {}),
    ...(appliedFilters.employee ? { employee_id: appliedFilters.employee } : {}),
    ...(appliedFilters.campaign ? { campaign_id: appliedFilters.campaign } : {}),
    ...(appliedFilters.salary ? { salary_slip_delivery_id: appliedFilters.salary } : {}),
    ...(appliedFilters.from ? { from: appliedFilters.from } : {}),
    ...(appliedFilters.to ? { to: appliedFilters.to } : {}),
  }), [appliedFilters]);

  const load = useCallback(async (page: number) => {
    const requestNumber = ++latestRequest.current;
    setLoading(true);
    try {
      let result = await getTelegramDeliveryHistory({ ...requestFilters, page, page_size: PAGE_SIZE });
      const lastValidPage = Math.max(1, Math.ceil(result.total / result.page_size));
      if (page > lastValidPage) {
        result = await getTelegramDeliveryHistory({ ...requestFilters, page: lastValidPage, page_size: PAGE_SIZE });
      }
      if (requestNumber === latestRequest.current) setHistory(result);
    } catch (error) {
      if (requestNumber === latestRequest.current) {
        toast({ title: getErrorMessage(error), variant: 'destructive' });
      }
    } finally {
      if (requestNumber === latestRequest.current) setLoading(false);
    }
  }, [requestFilters, toast]);

  useEffect(() => { void load(1); }, [load]);
  const totalPages = Math.max(1, Math.ceil(history.total / history.page_size));
  const applyFilters = () => {
    setAppliedFilters(filters);
    if (filters === appliedFilters) void load(1);
  };

  const localizedStatus = (status: TelegramDeliveryStatus) => t(STATUS_KEYS[status]);
  const localizedSource = (source: string) => t(SOURCE_KEYS[source] ?? 'telegramSourceGeneric');

  return (
    <section className={BOX} aria-labelledby="telegram-history-title" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 id="telegram-history-title" className="font-semibold">{t('telegramSentHistory')}</h3><p className="text-xs text-muted-foreground">{t('telegramSentHistoryDescription')}</p></div>
        <Button variant="outline" size="sm" aria-label={t('telegramRefreshHistory')} onClick={() => void load(history.page)} disabled={loading}><RefreshCw className="size-4" /></Button>
      </div>
      <HistoryFilterFields filters={filters} setFilters={setFilters} />
      <Button className="mb-3" size="sm" variant="secondary" onClick={applyFilters}>{t('telegramApplyFilters')}</Button>
      {loading ? <SkeletonPage label={t('loading')} variant="section" className="px-0" /> : history.rows.length === 0
        ? <p className="py-8 text-center text-sm text-muted-foreground">{t('telegramNoDeliveries')}</p>
        : <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b text-muted-foreground">
          <th className="p-2 text-start">{t('telegramHistoryTime')}</th><th className="p-2 text-start">{t('telegramHistoryBot')}</th><th className="p-2 text-start">{t('telegramHistoryRecipientSource')}</th><th className="p-2 text-start">{t('telegramHistorySafePreview')}</th><th className="p-2 text-start">{t('telegramHistoryStatus')}</th><th className="p-2" />
        </tr></thead><tbody>{history.rows.map((row) => <tr key={row.id} className="border-b last:border-0">
          <td className="whitespace-nowrap p-2">{new Date(row.created_at).toLocaleString(lang === 'ar' ? ARABIC_LOCALE : 'en-GB')}</td><td className="p-2">{t(ROLE_KEYS[row.bot_role])}</td>
          <td className="p-2">{row.employee_id ?? t(ROLE_KEYS[row.bot_role])}<br /><span className="text-muted-foreground">{localizedSource(row.delivery_source)}</span></td><td className="max-w-md p-2"><span className="line-clamp-2">{row.safe_preview_text}</span></td><td className="p-2">{localizedStatus(row.status)} · {row.attempt_count}</td>
          <td className="p-2"><Button size="sm" variant="ghost" onClick={async () => { try { setDetails(await getTelegramDeliveryDetails(row.id)); } catch (error) { toast({ title: getErrorMessage(error), variant: 'destructive' }); } }}>{t('telegramDetails')}</Button>{row.status === 'failed' && canEdit && ['test', 'operations_alert', 'executive_summary', 'generic'].includes(row.delivery_source) ? <Button size="sm" variant="outline" onClick={async () => { try { await retryTelegramDelivery(row.id); await load(history.page); } catch (error) { toast({ title: getErrorMessage(error), variant: 'destructive' }); } }}>{t('telegramRetry')}</Button> : null}</td>
        </tr>)}</tbody></table></div>}
      {history.total > history.page_size && <nav className="mt-4 flex items-center justify-end gap-2" aria-label={t('telegramSentHistory')}>
        <Button size="sm" variant="outline" aria-label={t('telegramPreviousPage')} disabled={loading || history.page <= 1} onClick={() => void load(history.page - 1)}>{t('telegramPreviousPage')}</Button>
        <span className="text-xs text-muted-foreground">{t('telegramPageOf', { page: history.page, total: totalPages })}</span>
        <Button size="sm" variant="outline" aria-label={t('telegramNextPage')} disabled={loading || history.page >= totalPages} onClick={() => void load(history.page + 1)}>{t('telegramNextPage')}</Button>
      </nav>}
      {details && <div className="mt-4 rounded-lg border bg-muted/20 p-4 text-xs"><div className="mb-2 flex justify-between gap-3"><strong>{details.delivery.safe_preview_text}</strong><Button size="sm" variant="ghost" aria-label={t('telegramCloseDetails')} onClick={() => setDetails(null)}>×</Button></div><p>{localizedSource(details.delivery.delivery_source)} · Telegram #{details.delivery.telegram_message_id ?? '—'}</p><ol className="mt-2 list-decimal ps-5">{details.attempts.map((attempt) => <li key={attempt.attempt_no}>#{attempt.attempt_no} · {localizedStatus(attempt.status as TelegramDeliveryStatus)} · {attempt.error_code ? t('telegramDeliveryFailureDetails') : '—'}</li>)}</ol></div>}
    </section>
  );
}
