import { useEffect, useMemo, useState } from 'react';
import { Eye, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { useLanguage } from '@app/providers/LanguageContext';
import { getErrorMessage } from '@services/serviceError';
import {
  getTelegramAudience,
  simulateTelegramRider,
  type RiderSimulation,
} from '@services/telegramService';

const BOX = 'rounded-xl border border-border bg-card p-4 shadow-sm';
const SCREEN_KEYS = {
  menu: 'telegramScreenMenu', orders_latest: 'telegramScreenLatestOrders', orders_month: 'telegramScreenMonthlyOrders',
  orders_target: 'telegramScreenOrdersTarget', profile: 'telegramScreenProfile', attendance: 'telegramScreenAttendance',
  vehicle: 'telegramScreenVehicle', documents: 'telegramScreenDocuments', violations: 'telegramScreenViolations',
  performance: 'telegramScreenPerformance', review: 'telegramScreenReview', ranking: 'telegramScreenRanking',
  my_requests: 'telegramScreenRequests', request_update: 'telegramScreenRequestUpdate', check_in: 'telegramScreenCheckIn',
  check_out: 'telegramScreenCheckOut', fault: 'telegramScreenFault', attendance_fix: 'telegramScreenAttendanceFix',
  iban: 'telegramScreenIban', name_change: 'telegramScreenNameChange', phone_change: 'telegramScreenPhoneChange',
  language_change: 'telegramScreenLanguageChange', document_update_id: 'telegramScreenUpdateId',
  document_update_iqama: 'telegramScreenUpdateIqama', document_update_license: 'telegramScreenUpdateLicense',
  document_update_personal: 'telegramScreenUpdatePersonal', salary_slip_resend: 'telegramScreenSalaryResend',
  campaign_response: 'telegramScreenCampaignResponse',
} as const;

export function TelegramRiderSimulatorPanel() {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const [riders, setRiders] = useState<Array<{ employee_id: string; employee_name: string }>>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [locale, setLocale] = useState<'ar' | 'en'>(isRTL ? 'ar' : 'en');
  const [screen, setScreen] = useState<keyof typeof SCREEN_KEYS>('menu');
  const [preview, setPreview] = useState<RiderSimulation | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getTelegramAudience().then((data) => setRiders(data.rows)).catch(() => setRiders([]));
  }, []);

  const selectedRider = useMemo(
    () => riders.find((rider) => rider.employee_id === employeeId)?.employee_name ?? t('telegramSelectRider'),
    [employeeId, riders, t],
  );
  const languageLabel = t(locale === 'ar' ? 'telegramLanguageArabic' : 'telegramLanguageEnglish');
  const run = async () => {
    if (!employeeId) return;
    setLoading(true);
    try {
      setPreview(await simulateTelegramRider({ employeeId, locale, screen }));
    } catch (error) {
      toast({ title: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className={BOX} aria-labelledby="rider-simulator-title" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h3 id="rider-simulator-title" className="flex items-center gap-2 font-semibold"><Eye className="size-4" />{t('telegramViewAsRider')}</h3><p className="text-xs text-muted-foreground">{t('telegramSimulationReadOnly')}</p></div>
        <Badge variant="outline">{t('telegramSimulation')}</Badge>
      </div>
      <p className="mb-3 text-xs font-medium" role="status">{t('telegramSimulationContext', { rider: selectedRider, language: languageLabel })}</p>
      <div className="grid gap-3 md:grid-cols-4">
        <Select value={employeeId} onValueChange={setEmployeeId}><SelectTrigger aria-label={t('telegramRiderLabel')}><SelectValue placeholder={t('telegramSelectRider')} /></SelectTrigger><SelectContent>{riders.map((rider) => <SelectItem key={rider.employee_id} value={rider.employee_id}>{rider.employee_name}</SelectItem>)}</SelectContent></Select>
        <Select value={screen} onValueChange={(value) => setScreen(value as keyof typeof SCREEN_KEYS)}><SelectTrigger aria-label={t('telegramScreenLabel')}><SelectValue /></SelectTrigger><SelectContent>{Object.entries(SCREEN_KEYS).map(([value, key]) => <SelectItem key={value} value={value}>{t(key)}</SelectItem>)}</SelectContent></Select>
        <Select value={locale} onValueChange={(value) => setLocale(value as 'ar' | 'en')}><SelectTrigger aria-label={t('telegramLanguageLabel')}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ar">{t('telegramLanguageArabic')}</SelectItem><SelectItem value="en">{t('telegramLanguageEnglish')}</SelectItem></SelectContent></Select>
        <Button onClick={() => void run()} disabled={!employeeId || loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : t('telegramPreview')}</Button>
      </div>
      {preview && <div className="mt-4 rounded-xl bg-[hsl(var(--telegram-chat))] p-5 text-sm leading-7 text-white whitespace-pre-wrap" dir={preview.locale === 'ar' ? 'rtl' : 'ltr'}>{preview.text}<p className="mt-3 border-t border-white/15 pt-2 text-xs text-white/60">{t('telegramReadOnly')} · {preview.employee.name} · {t(preview.locale === 'ar' ? 'telegramLanguageArabic' : 'telegramLanguageEnglish')} · {preview.data_as_of ?? '—'}</p></div>}
    </section>
  );
}
