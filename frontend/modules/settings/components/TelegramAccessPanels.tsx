import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Link2, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Switch } from '@shared/components/ui/switch';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { useLanguage } from '@app/providers/LanguageContext';
import { getErrorMessage } from '@services/serviceError';
import {
  createTelegramActorLink, getTelegramActorCandidates, getTelegramActorMappings,
  getTelegramAlertConfig, updateTelegramActorMapping, updateTelegramAlertConfig,
  type TelegramActorMapping,
} from '@services/telegramService';

const BOX = 'rounded-xl border border-border bg-card p-4 shadow-sm';
const EXECUTIVE_DOMAIN_KEYS = {
  'executive.summary': 'telegramDomainSummary',
  'executive.workforce': 'telegramDomainWorkforce',
  'executive.operations': 'telegramDomainOperations',
  'executive.fleet': 'telegramDomainFleet',
  'executive.compliance': 'telegramDomainCompliance',
  'executive.requests': 'telegramDomainRequests',
  'executive.finance': 'telegramDomainFinance',
  'executive.finance.payroll': 'telegramDomainPayroll',
} as const;
const EXECUTIVE_DOMAINS = Object.keys(EXECUTIVE_DOMAIN_KEYS);

function ActorMappings({ role, canEdit }: Readonly<{ role: 'operations' | 'executive'; canEdit: boolean }>) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [rows, setRows] = useState<TelegramActorMapping[]>([]);
  const [userId, setUserId] = useState('');
  const [code, setCode] = useState('');
  const [candidates, setCandidates] = useState<Array<{ id: string; name: string }>>([]);
  const [domains, setDomains] = useState<string[]>(['executive.summary']);
  const load = useCallback(() => getTelegramActorMappings()
    .then((result) => setRows(result.rows))
    .catch((error) => toast({ title: getErrorMessage(error), variant: 'destructive' })), [toast]);
  const loadCandidates = useCallback(() => getTelegramActorCandidates()
    .then((response) => setCandidates(response.rows))
    .catch((error) => toast({ title: getErrorMessage(error), variant: 'destructive' })), [toast]);
  useEffect(() => { void load(); void loadCandidates(); }, [load, loadCandidates]);
  const create = async () => {
    try {
      const result = await createTelegramActorLink({ userId, roles: [role], executiveDomains: role === 'executive' ? domains : [] });
      setCode(result.code);
    } catch (error) { toast({ title: getErrorMessage(error), variant: 'destructive' }); }
  };
  const toggle = async (row: TelegramActorMapping) => {
    try { await updateTelegramActorMapping({ ...row, is_active: !row.is_active }); await load(); }
    catch (error) { toast({ title: getErrorMessage(error), variant: 'destructive' }); }
  };
  return <div className="space-y-3">
    <div className="flex gap-2"><Select value={userId} onValueChange={setUserId}><SelectTrigger aria-label={t('telegramWaslaUser')}><SelectValue placeholder={t('telegramSelectWaslaUser')} /></SelectTrigger><SelectContent>{candidates.map((candidate) => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}</SelectContent></Select><Button onClick={() => void create()} disabled={!canEdit || !userId}><Link2 className="me-1 size-4" />{t('telegramLinkCode')}</Button></div>
    {role === 'executive' && <fieldset className="flex flex-wrap gap-3 rounded-lg border p-3"><legend className="px-1 text-xs font-medium">{t('telegramExplicitDomains')}</legend>{EXECUTIVE_DOMAINS.map((domain) => <Checkbox key={domain} checked={domains.includes(domain)} onCheckedChange={(checked) => setDomains((current) => checked ? [...current, domain] : current.filter((entry) => entry !== domain))}>{t(EXECUTIVE_DOMAIN_KEYS[domain as keyof typeof EXECUTIVE_DOMAIN_KEYS])}</Checkbox>)}</fieldset>}
    {code && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-mono text-sm text-amber-950" role="status">/link {code}</div>}
    <div className="space-y-2">{rows.filter((row) => role === 'operations' ? row.operations_enabled : row.executive_enabled).map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"><span>{row.user_name}</span><span className={row.is_active ? 'text-emerald-600' : 'text-muted-foreground'}>{t(row.is_active ? 'telegramMappingActive' : 'telegramMappingDisabled')}</span>{role === 'executive' && <span>{row.executive_domains.map((domain) => t(EXECUTIVE_DOMAIN_KEYS[domain as keyof typeof EXECUTIVE_DOMAIN_KEYS] ?? 'telegramDomainUnknown')).join(', ')}</span>}<Button size="sm" variant="outline" disabled={!canEdit} onClick={() => void toggle(row)}>{t(row.is_active ? 'telegramDisable' : 'telegramEnable')}</Button></div>)}</div>
  </div>;
}

export function TelegramOperationsPanel({ canEdit }: Readonly<{ canEdit: boolean }>) {
  const { t } = useTranslation(); const { isRTL } = useLanguage(); const { toast } = useToast();
  const [enabled, setEnabled] = useState(false); const [thresholds, setThresholds] = useState('60,30,15,7,0,-1');
  const [configLoaded, setConfigLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    getTelegramAlertConfig()
      .then((config) => {
        if (!active) return;
        setEnabled(config.is_enabled);
        setThresholds(config.thresholds.join(','));
        setConfigLoaded(true);
      })
      .catch((error) => { if (active) toast({ title: getErrorMessage(error), variant: 'destructive' }); });
    return () => { active = false; };
  }, [toast]);
  const save = async () => { const values = thresholds.split(',').map(Number).filter(Number.isInteger); try { await updateTelegramAlertConfig(enabled, values); toast({ title: t('telegramAlertsSaved') }); } catch (error) { toast({ title: getErrorMessage(error), variant: 'destructive' }); } };
  return <section className={BOX} dir={isRTL ? 'rtl' : 'ltr'}><h3 className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" />{t('telegramOperationsAlerts')}</h3><p className="mb-4 text-xs text-muted-foreground">{t('telegramOperationsAlertsDescription')}</p><div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border p-3"><Switch checked={enabled} onCheckedChange={setEnabled} disabled={!canEdit || !configLoaded} aria-label={t('telegramOperationsAlerts')} /><Input value={thresholds} onChange={(event) => setThresholds(event.target.value)} disabled={!canEdit || !configLoaded} className="max-w-xs" aria-label={t('telegramAlertThresholds')} /><Button onClick={() => void save()} disabled={!canEdit || !configLoaded}>{t('telegramSaveAlerts')}</Button></div><ActorMappings role="operations" canEdit={canEdit} /></section>;
}

export function TelegramExecutiveAccessPanel({ canEdit }: Readonly<{ canEdit: boolean }>) {
  const { t } = useTranslation(); const { isRTL } = useLanguage();
  return <section className={BOX} dir={isRTL ? 'rtl' : 'ltr'}><h3 className="mb-1 flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" />{t('telegramExecutiveAccess')}</h3><p className="mb-4 text-xs text-muted-foreground">{t('telegramExecutiveAccessDescription')}</p><ActorMappings role="executive" canEdit={canEdit} /></section>;
}
