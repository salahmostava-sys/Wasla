import { formatStandardDateTime } from '@shared/lib/formatters';

import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle,
  ClipboardCopy,
  Clock,
  Search,
  X,
  RefreshCw,
} from 'lucide-react';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { escapeHtml } from '@shared/lib/security';
import { printHtmlDocument } from '@shared/lib/printing';
import { addDays, format } from 'date-fns';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { downloadAoaWorkbook, downloadJsonWorkbook } from '@shared/lib/xlsx';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { useAlerts } from '@shared/hooks/useAlerts';
import { alertQueryKeys, invalidateAlertData, updateCachedAlertPages } from '@shared/lib/queryKeys/alerts';
import type { Alert } from '@shared/lib/alertsBuilder';
import { alertsService } from '@services/alertsService';
import { getErrorMessage } from '@services/serviceError';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@app/providers/AuthContext';
import { useLanguage } from '@app/providers/LanguageContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePermissions } from '@shared/hooks/usePermissions';
import { usePersistentState } from '@shared/hooks/usePersistentState';
import { useDebouncedValue } from '@shared/hooks/useDebouncedValue';
import {
  AlertWorkflowDialog,
  type AlertWorkflowForm,
} from '@modules/alerts/components/AlertWorkflowDialog';
import { AlertCard, AlertTypeIcon } from '@modules/alerts/components/AlertCard';
import { AlertsSummaryCards } from '@modules/alerts/components/AlertsSummaryCards';
import { ResolveAlertDialog } from '@modules/alerts/components/ResolveAlertDialog';
import {
  DeferAlertDialog,
  MAX_DEFER_DAYS,
  MIN_DEFER_DAYS,
  parseDeferDays,
} from '@modules/alerts/components/DeferAlertDialog';
import {
  ALERT_TYPE_FILTERS,
  calculateAlertStats,
  countHiddenSnoozedAlerts,
  getResidencyCostCardForAlerts,
  compareAlerts,
  filterAlerts,
  formatAlertDate,
  getAlertCost,
  getAlertTypeFilterLabel,
  getAlertTypeLabel,
  getCommercialRecords,
  getSeverityLabel,
  getSeverityPrintColor,
  getStatsFilters,
  getWorkflowLabel,
  getWorkflowStatus,
  getWorkflowTarget,
  hasActiveAlertFilters,
  isAlertAttentionFilter,
  isAlertSeverityFilter,
  isAlertTypeFilter,
  isAlertWorkflowFilter,
  isSnoozeHidden,
  workflowSummaryLine,
  type AlertFilters,
} from '@modules/alerts/lib/alertsViewModel';
import { DateRangeField } from '@shared/components/DateRangeField';

/** مهلة قبل تمديد أفق الاستعلام: مدى التاريخ جزء من مفتاح الاستعلام، فكل تعديل يعيد جلب ثمانية استعلامات. */
const HORIZON_DEBOUNCE_MS = 600;

/**
 * دفعة العرض الأولى وحجم كل «عرض المزيد». الصفحة كانت ترسم كل تنبيه نشط كبطاقة كاملة في DOM؛
 * البطاقة ثقيلة (قائمة تعريف من ستة حقول وأربعة أزرار)، فمئات التنبيهات تعني آلاف العُقد عند
 * كل تغيير فلتر. التصدير والطباعة ونسخ الملخص تبقى على كل النتائج المفلترة لا على المعروض.
 */
const ALERTS_PAGE_SIZE = 30;

const Alerts = () => {
  const [typeFilter, setTypeFilter] = usePersistentState('list:alerts:type:v1', 'all', isAlertTypeFilter);
  const [severityFilter, setSeverityFilter] = usePersistentState('list:alerts:severity:v1', 'all', isAlertSeverityFilter);
  const [workflowFilter, setWorkflowFilter] = usePersistentState('list:alerts:workflow:v1', 'all', isAlertWorkflowFilter);
  const [attentionFilter, setAttentionFilter] = usePersistentState('list:alerts:attention:v1', 'all', isAlertAttentionFilter);
  const [crFilter, setCrFilter] = usePersistentState('list:alerts:commercial-record:v1', 'all', (value): value is string => typeof value === 'string');
  const [search, setSearch] = usePersistentState('list:alerts:search:v1', '', (value): value is string => typeof value === 'string');
  const [dueDateFrom, setDueDateFrom] = usePersistentState('list:alerts:due-date-from:v1', '', (value): value is string => typeof value === 'string');
  const [dueDateTo, setDueDateTo] = usePersistentState('list:alerts:due-date-to:v1', '', (value): value is string => typeof value === 'string');
  const [resolveDialog, setResolveDialog] = useState<Alert | null>(null);
  const [deferDialog, setDeferDialog] = useState<Alert | null>(null);
  const [deferDays, setDeferDays] = useState('7');
  const [resolveNote, setResolveNote] = useState('');
  const [workflowDialog, setWorkflowDialog] = useState<Alert | null>(null);
  const [workflowSaving, setWorkflowSaving] = useState(false);
  const [actionSaving, setActionSaving] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(ALERTS_PAGE_SIZE);

  const { toast } = useToast();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isRTL } = useLanguage();
  const { permissions } = usePermissions('alerts');
  const queryClient = useQueryClient();
  const debouncedHorizon = useDebouncedValue(dueDateTo, HORIZON_DEBOUNCE_MS);
  const alertsQuery = useAlerts({ minHorizonDate: debouncedHorizon || undefined });
  const todayIso = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const assigneesQuery = useQuery({
    queryKey: alertQueryKeys.assignableUsers(alertsQuery.uid),
    queryFn: alertsService.fetchAssignableUsers,
    enabled: permissions.can_edit,
    staleTime: 5 * 60_000,
  });

  const localAlerts = useMemo<Alert[]>(() => alertsQuery.data ?? [], [alertsQuery.data]);
  const hasLoadedAlerts = alertsQuery.data !== undefined;

  // ── Derived state ─────────────────────────────────────────────────────────
  const activeAlerts = useMemo(() => localAlerts.filter((alert) => !alert.resolved), [localAlerts]);
  const resolved = useMemo(() => localAlerts.filter((alert) => alert.resolved), [localAlerts]);
  const commercialRecords = useMemo(() => getCommercialRecords(activeAlerts), [activeAlerts]);

  useEffect(() => {
    if (alertsQuery.data && crFilter !== 'all' && !commercialRecords.includes(crFilter)) {
      setCrFilter('all');
    }
  }, [alertsQuery.data, commercialRecords, crFilter, setCrFilter]);

  const filters = useMemo<AlertFilters>(() => ({
    type: typeFilter,
    severity: severityFilter,
    workflow: workflowFilter,
    attention: attentionFilter,
    commercialRecord: crFilter,
    search,
    dueDateFrom,
    dueDateTo,
  }), [attentionFilter, crFilter, dueDateFrom, dueDateTo, search, severityFilter, typeFilter, workflowFilter]);
  const filtered = useMemo(() => filterAlerts(activeAlerts, filters, todayIso), [activeAlerts, filters, todayIso]);
  const visibleAlerts = useMemo(() => [...filtered].sort(compareAlerts), [filtered]);
  const pagedAlerts = useMemo(() => visibleAlerts.slice(0, visibleLimit), [visibleAlerts, visibleLimit]);
  const hiddenByPagingCount = visibleAlerts.length - pagedAlerts.length;
  const showMoreAlerts = () => setVisibleLimit((limit) => limit + ALERTS_PAGE_SIZE);
  // كل تغيير فلتر يعيد العرض إلى الدفعة الأولى — نتيجة جديدة تُقرأ من أولها لا من حيث توسّعت السابقة.
  useEffect(() => { setVisibleLimit(ALERTS_PAGE_SIZE); }, [filters]);
  const hiddenSnoozedCount = useMemo(
    () => countHiddenSnoozedAlerts(activeAlerts, filters, todayIso),
    [activeAlerts, filters, todayIso],
  );
  const hasActiveFilters = hasActiveAlertFilters(filters);
  const statsFilters = useMemo<AlertFilters>(() => getStatsFilters(filters), [filters]);
  const statsSource = useMemo(
    () => filterAlerts(activeAlerts, statsFilters, todayIso),
    [activeAlerts, statsFilters, todayIso],
  );
  /**
   * إجماليات الصفحة — بلا فلاتر المستخدم حتى لا يتغيّر العنوان أثناء الكتابة في البحث، لكن
   * مع استثناء المؤجَّل المخفي: بدونه كان العنوان يقول «29 نشط» بينما البطاقة وشريط الفلاتر
   * والقائمة تقول 28، والفرق تنبيه مؤجَّل لا يظهر في أي مكان — ثلاثة أرقام ضد رقم واحد.
   */
  const totalStats = useMemo(
    () => calculateAlertStats(activeAlerts.filter((alert) => !isSnoozeHidden(alert, todayIso))),
    [activeAlerts, todayIso],
  );
  const statsForCards = useMemo(() => calculateAlertStats(statsSource), [statsSource]);
  const { activeCount: activeAlertsCount } = statsForCards;
  const hasDueDateRangeFilter = Boolean(dueDateFrom || dueDateTo);
  const residencyCostCard = useMemo(
    () => getResidencyCostCardForAlerts(filtered, hasDueDateRangeFilter),
    [filtered, hasDueDateRangeFilter],
  );
  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSeverityFilter('all');
    setWorkflowFilter('all');
    setAttentionFilter('all');
    setCrFilter('all');
    setDueDateFrom('');
    setDueDateTo('');
  };

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleResolve = async () => {
    if (!resolveDialog || actionSaving) return;
    const targetAlert = resolveDialog;
    setActionSaving(true);
    try {
      await alertsService.saveWorkflow(getWorkflowTarget(targetAlert), {
        status: 'resolved',
        assignedTo: targetAlert.assignedTo ?? user?.id ?? null,
        estimatedCost: getAlertCost(targetAlert),
        resolutionNote: resolveNote.trim() || targetAlert.resolutionNote || null,
        dueDate: targetAlert.dueDate,
        actorId: user?.id ?? null,
      });

      // Optimistically set resolved = true in query cache so alert disappears instantly
      updateCachedAlertPages(queryClient, alertsQuery.uid, (oldData) => {
        if (!oldData) return oldData;
        return oldData.map((item) =>
          item.id === targetAlert.id || (item.sourceKey && item.sourceKey === targetAlert.sourceKey)
            ? { ...item, resolved: true, workflowStatus: 'resolved' }
            : item
        );
      });

      // التحديث المتفائل أعلاه أخفى التنبيه بالفعل، فالحوار يُغلق فوراً وإعادة الجلب (ثمانية
      // استعلامات، مهلتها 45 ثانية) تجري في الخلفية بمؤشر «جارٍ التحديث…» في العنوان. الانتظار
      // قبل الإغلاق كان يترك الحوار مفتوحاً بلا أي أثر مرئي للضغطة.
      setResolveDialog(null);
      setResolveNote('');
      toast({ title: t('alertsResolvedToast'), description: t('alertsResolvedToastBody', { name: targetAlert.entityName }) });
      void invalidateAlertData(queryClient, alertsQuery.uid).catch(() => {});
    } catch (error) {
      toast({ title: t('alertsResolveErrorTitle'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setActionSaving(false);
    }
  };

  const handleDefer = async () => {
    if (!deferDialog || actionSaving) return;
    const targetAlert = deferDialog;
    const { days, invalid } = parseDeferDays(deferDays);
    if (invalid) {
      toast({ title: t('alertsDeferInvalidTitle'), description: t('alertsDeferInvalidBody', { min: MIN_DEFER_DAYS, max: MAX_DEFER_DAYS }), variant: 'destructive' });
      return;
    }
    const dueDate = format(addDays(new Date(), days), 'yyyy-MM-dd');

    setActionSaving(true);
    try {
      await alertsService.saveWorkflow(getWorkflowTarget(targetAlert), {
        status: 'snoozed',
        assignedTo: targetAlert.assignedTo ?? null,
        estimatedCost: getAlertCost(targetAlert),
        resolutionNote: targetAlert.resolutionNote ?? null,
        dueDate,
        actorId: user?.id ?? null,
      });

      updateCachedAlertPages(queryClient, alertsQuery.uid, (oldData) => {
        if (!oldData) return oldData;
        return oldData.map((item) =>
          item.id === targetAlert.id || (item.sourceKey && item.sourceKey === targetAlert.sourceKey)
            ? { ...item, workflowStatus: 'snoozed', snoozedUntil: dueDate }
            : item
        );
      });

      setDeferDialog(null);
      setDeferDays('7');
      toast({ title: t('alertsDeferredToast'), description: t('alertsDeferredToastBody', { count: days, date: formatAlertDate(dueDate) }) });
      void invalidateAlertData(queryClient, alertsQuery.uid).catch(() => {});
    } catch (error) {
      toast({ title: t('alertsDeferErrorTitle'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setActionSaving(false);
    }
  };

  const handleWorkflowSave = async (alert: Alert, form: AlertWorkflowForm) => {
    setWorkflowSaving(true);
    try {
      await alertsService.saveWorkflow(getWorkflowTarget(alert), {
        status: form.status,
        assignedTo: form.assignedTo,
        estimatedCost: form.estimatedCost,
        resolutionNote: form.note,
        dueDate: alert.dueDate,
        actorId: user?.id ?? null,
      });

      updateCachedAlertPages(queryClient, alertsQuery.uid, (oldData) => {
        if (!oldData) return oldData;
        const assignedUser = assigneesQuery.data?.find((assignee) => assignee.id === form.assignedTo);
        return oldData.map((item) =>
          item.id === alert.id || (item.sourceKey && item.sourceKey === alert.sourceKey)
            ? {
                ...item,
                workflowStatus: form.status,
                assignedTo: form.assignedTo,
                assignedName: assignedUser?.name || assignedUser?.email
                  || (form.assignedTo === item.assignedTo ? item.assignedName : null),
                estimatedCost: form.estimatedCost,
                resolutionNote: form.note,
                resolved: false,
              }
            : item
        );
      });

      setWorkflowDialog(null);
      toast({ title: t('alertsWorkflowSavedToast') });
      void invalidateAlertData(queryClient, alertsQuery.uid).catch(() => {});
    } catch (error) {
      toast({ title: t('alertsWorkflowSaveErrorTitle'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setWorkflowSaving(false);
    }
  };

  /** أعمدة التقرير والتصدير — مترجمة مرة واحدة لتبقى الطباعة وExcel والقالب على نفس الترتيب والتسمية. */
  const reportColumns = () => [
    t('alertColType'),
    t('alertColEntity'),
    t('alertCommercialRecordLabel'),
    t('alertColDueDate'),
    t('alertColDaysLeft'),
    t('alertColSeverity'),
  ];

  const handlePrint = () => {
    const rows = visibleAlerts.map(a => `<tr><td>${escapeHtml(getAlertTypeLabel(a.type))}</td><td>${escapeHtml(a.entityName)}</td><td>${escapeHtml(a.commercialRecordName || '—')}</td><td>${escapeHtml(formatAlertDate(a.dueDate))}</td><td style="text-align:center">${escapeHtml(String(a.daysLeft ?? '—'))}</td><td style="text-align:center;font-weight:700;color:${getSeverityPrintColor(a.severity)}">${escapeHtml(getSeverityLabel(a.severity))}</td></tr>`).join('');
    const headers = reportColumns().map((label) => `<th>${escapeHtml(label)}</th>`).join('');
    // الاتجاه يتبع لغة الواجهة — المستند المطبوع منفصل عن الصفحة ولا يرث dir منها.
    const dir = isRTL ? 'rtl' : 'ltr';
    const align = isRTL ? 'right' : 'left';
    printHtmlDocument({
      title: t('alertsPrintTitle'),
      css: `*{box-sizing:border-box;margin:0;padding:0}body{font-family:"Tajawal","IBM Plex Sans Arabic",sans-serif;font-size:11px;direction:${dir};color:#061735;background:#fff}h2{text-align:center;margin-bottom:8px;font-size:15px}p.sub{text-align:center;color:#061735;font-size:11px;margin-bottom:12px}table{width:100%;border-collapse:collapse}th{background:#1f54ad;color:#fff;padding:6px 8px;text-align:${align};font-size:10px}td{padding:5px 8px;border-bottom:1px solid #e0e0e0;text-align:${align}}tr:nth-child(even) td{background:#f9f9f9}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`,
      bodyHtml: `<h2>${escapeHtml(t('alertsPrintHeading'))}</h2><p class="sub">${escapeHtml(t('alertsPrintSubtitle', { count: visibleAlerts.length, date: formatStandardDateTime(new Date()) }))}</p><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`,
      printDelayMs: 500,
    });
  };

  const handleExport = async () => {
    const rows = visibleAlerts.map(a => ({
        [t('alertColSeverity')]: getSeverityLabel(a.severity),
        [t('alertColType')]: getAlertTypeLabel(a.type),
        [t('alertColEntity')]: a.entityName,
        [t('alertCommercialRecordLabel')]: a.commercialRecordName ?? '',
        [t('alertColDueDate')]: a.dueDate,
        [t('alertColDaysLeft')]: a.daysLeft,
        [t('alertColWorkflow')]: getWorkflowLabel(getWorkflowStatus(a)),
        [t('assignee')]: a.assignedName || t('unassigned'),
        [t('alertColEstimatedCost')]: getAlertCost(a) ?? '',
        [t('followUpNote')]: a.resolutionNote ?? '',
    }));
    await downloadJsonWorkbook(rows, {
      sheetName: t('alertsSheetName'),
      fileName: t('alertsExportFileName', { date: format(new Date(), 'yyyy-MM-dd') }),
    });
  };

  const copyWorkflowSummary = async () => {
    try {
      // من القائمة المفروزة بالأولوية كالتصدير والطباعة — القصّ على 50 من ترتيب غير مفروز كان
      // يعطي أول خمسين عشوائياً لا أعلى خمسين أولوية.
      const summarised = visibleAlerts.slice(0, 50);
      const lines = summarised.map(workflowSummaryLine);
      const remaining = visibleAlerts.length - summarised.length;
      const footer = remaining > 0 ? `\n${t('alertsSummaryMore', { count: remaining })}` : '';
      const header = t('alertsSummaryHeader', { count: visibleAlerts.length });
      await navigator.clipboard.writeText(`${header}\n${lines.join('\n')}${footer}`);
      toast({ title: t('alertsSummaryCopiedToast') });
    } catch (error) {
      toast({ title: t('alertsSummaryCopyErrorTitle'), description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const handleDownloadTemplate = async () => {
    const rows = visibleAlerts.map((alert) => [
        getAlertTypeLabel(alert.type),
        alert.entityName,
        alert.commercialRecordName ?? '',
        alert.dueDate,
        alert.daysLeft,
        getSeverityLabel(alert.severity),
    ]);
    await downloadAoaWorkbook([reportColumns(), ...rows], {
      sheetName: t('alertsTemplateSheet'),
      fileName: 'template_alerts.xlsx',
    });
  };

  const typeOptions = ALERT_TYPE_FILTERS;

  let alertsContent = null;
  if (alertsQuery.isLoading) {
    alertsContent = (
      <div className="space-y-2" role="status" aria-busy="true" aria-label={t('alertsLoadingLabel')}>
        {[1, 2, 3].map((row) => (
          <div key={row} className="h-28 animate-pulse rounded-lg border border-border/50 bg-muted/40" />
        ))}
      </div>
    );
  } else if (alertsQuery.isError && !hasLoadedAlerts) {
    alertsContent = null;
  } else if (filtered.length === 0) {
    alertsContent = (
      <div className="bg-card border border-border/50 p-12 text-center rounded-lg">
        <CheckCircle size={40} className="mx-auto text-success mb-3" />
        <p className="font-semibold text-foreground">
          {hasActiveFilters ? t('alertsNoMatches') : t('alertsNoneActive')}
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          {hasActiveFilters ? t('alertsNoMatchesHint') : t('alertsNoneActiveHint')}
        </p>
        {hasActiveFilters && (
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={resetFilters}>
            {t('alertsClearFilters')}
          </Button>
        )}
      </div>
    );
  } else {
    alertsContent = (
      <>
        <ul className="space-y-3" aria-label={t('alertsListLabel')}>
          {pagedAlerts.map((alert) => (
            <li key={alert.id}>
              <AlertCard
                alert={alert}
                canEdit={permissions.can_edit}
                onManage={setWorkflowDialog}
                onDefer={setDeferDialog}
                onResolve={setResolveDialog}
              />
            </li>
          ))}
        </ul>
        {hiddenByPagingCount > 0 && (
          <div className="flex flex-col items-center gap-1.5 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={showMoreAlerts}>
              {t('alertsShowMore', { count: Math.min(hiddenByPagingCount, ALERTS_PAGE_SIZE) })}
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t('alertsShownOfTotal', { shown: pagedAlerts.length, total: visibleAlerts.length })}
            </span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="ds-page alerts-page space-y-4">
      <div className="page-header">
        <nav className="page-breadcrumb">
          <span>{t('home')}</span>
          <span className="page-breadcrumb-sep">/</span>
          <span>{t('alerts')}</span>
        </nav>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title flex items-center gap-2"><Bell size={20} /> {t('alertsPageTitle')}</h1>
            <p className="page-subtitle">
              {alertsQuery.isLoading
                ? t('loading')
                : !hasLoadedAlerts && alertsQuery.isError
                  ? t('alertsLoadErrorHint')
                : t('alertsPageSubtitle', {
                  active: totalStats.activeCount.toLocaleString('en-US'),
                  overdue: totalStats.overdueCount.toLocaleString('en-US'),
                })}
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            {alertsQuery.isFetching && !alertsQuery.isLoading && (
              <span className="text-xs text-muted-foreground animate-pulse">{t('alertsRefreshing')}</span>
            )}
            <div className="min-w-0 flex-1 sm:flex-none" title={t('alertsDateRangeHint')}>
              {/* الحل الالتفافي بـ onInput لم يعد له داعٍ: كان لازماً لأن بعض إصدارات
                  Chromium/Edge تُطلق change فقط عند الاختيار من تقويم type=date بالفأرة،
                  وonChange في React مبني على input. المنتقي هنا أزرار عادية لا حقل تاريخ
                  أصلي، فلا وجود للعلة. */}
              <DateRangeField
                from={dueDateFrom}
                to={dueDateTo}
                onChange={({ from, to }) => { setDueDateFrom(from); setDueDateTo(to); }}
                className="w-full sm:w-56 [&>[role=button]]:bg-card"
              />
            </div>
            <FileActionsMenu
              disabled={!hasLoadedAlerts}
              onExport={handleExport}
              onDownloadTemplate={handleDownloadTemplate}
              onPrint={handlePrint}
              labels={{
                export: t('alertsExportLabel'),
                template: t('downloadTemplate'),
                print: t('alertsPrintLabel'),
              }}
              triggerText={t('alertsDataMenu')}
              extraMenuItems={
                <>
                  <DropdownMenuItem onClick={() => void copyWorkflowSummary()} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                    <ClipboardCopy size={14} className="text-muted-foreground shrink-0" />
                    <span>{t('alertsCopySummary')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={alertsQuery.isFetching} onClick={() => alertsQuery.refetch().catch(() => {})} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                    <RefreshCw size={14} className="text-muted-foreground shrink-0" />
                    <span>{t('alertsRefreshNow')}</span>
                  </DropdownMenuItem>
                </>
              }
            />
          </div>
        </div>
      </div>

      {/* Error state */}
      {alertsQuery.isError && !alertsQuery.isLoading && (
        <QueryErrorRetry
          error={alertsQuery.error}
          onRetry={() => alertsQuery.refetch().catch(() => {})}
          isFetching={alertsQuery.isFetching}
          title={t('alertsLoadErrorTitle')}
          hint={t('alertsLoadErrorHint')}
        />
      )}

      {hasLoadedAlerts && <AlertsSummaryCards
        stats={statsForCards}
        residencyCostCard={residencyCostCard}
        attentionFilter={attentionFilter}
        onAttentionFilterChange={setAttentionFilter}
        typeFilter={typeFilter}
        onTypeFilterToggle={(next) => setTypeFilter(typeFilter === next ? 'all' : next)}
        hasActiveFilters={hasActiveFilters}
      />}

      {hasLoadedAlerts && <section className="bg-card border border-border/50 p-3 rounded-lg" aria-label={t('alertsFiltersLabel')}>
        <div className="flex flex-col gap-2">
          <div className="grid w-full min-w-0 gap-2 sm:grid-cols-2 xl:flex xl:items-center">
            <div className="relative min-w-0 sm:col-span-2 xl:w-44 xl:shrink-0">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label={t('alertsSearchLabel')} placeholder={t('alertsSearchPlaceholder')} className="ps-8 pe-3" inputClassName="text-start" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={typeFilter} onValueChange={(value) => { if (isAlertTypeFilter(value)) setTypeFilter(value); }}>
              <SelectTrigger aria-label={t('alertTypeFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertTypeFilterLabel')} /></SelectTrigger>
              <SelectContent>
                {typeOptions.map((type) => <SelectItem key={type} value={type}>{getAlertTypeFilterLabel(type)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={severityFilter} onValueChange={(value) => { if (isAlertSeverityFilter(value)) setSeverityFilter(value); }}>
              <SelectTrigger aria-label={t('alertSeverityFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertSeverityFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertSeverityFilterAll')}</SelectItem>
                <SelectItem value="urgent">{t('alertSeverityUrgent')}</SelectItem>
                <SelectItem value="warning">{t('alertSeverityWarning')}</SelectItem>
                <SelectItem value="info">{t('alertSeverityInfo')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={workflowFilter} onValueChange={(value) => { if (isAlertWorkflowFilter(value)) setWorkflowFilter(value); }}>
              <SelectTrigger aria-label={t('alertWorkflowFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertWorkflowFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertWorkflowFilterAll')}</SelectItem>
                <SelectItem value="open">{t('openStatus')}</SelectItem>
                <SelectItem value="in_progress">{t('inProgressStatus')}</SelectItem>
                <SelectItem value="snoozed">{t('alertWorkflowSnoozed')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={attentionFilter} onValueChange={(value) => { if (isAlertAttentionFilter(value)) setAttentionFilter(value); }}>
              <SelectTrigger aria-label={t('alertAttentionFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertAttentionFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertAttentionFilterAll')}</SelectItem>
                <SelectItem value="overdue">{t('alertAttentionOverdue')}</SelectItem>
                <SelectItem value="due_7_days">{t('alertAttentionDue7Days')}</SelectItem>
                <SelectItem value="unassigned">{t('alertAttentionUnassigned')}</SelectItem>
              </SelectContent>
            </Select>
            {commercialRecords.length > 0 && (
              <Select value={crFilter} onValueChange={setCrFilter}>
                <SelectTrigger aria-label={t('alertCommercialRecordLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertCommercialRecordLabel')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('alertCommercialRecordAll')}</SelectItem>
                  {commercialRecords.map((record) => <SelectItem key={record} value={record}>{record}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-1.5">
            <span role="status" aria-live="polite" aria-atomic="true" className="text-xs font-medium leading-relaxed text-foreground">
              {t('alertsFilteredCount', {
                shown: filtered.length.toLocaleString('en-US'),
                total: activeAlertsCount.toLocaleString('en-US'),
              })}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
              {/* المؤجَّلات مخفية بحكم كونها مؤجَّلة — لكن الإخفاء يُعلن عن نفسه ويقدّم مدخلاً إليه. */}
              {hiddenSnoozedCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 gap-1.5 px-2 text-xs text-muted-foreground sm:h-7"
                  onClick={() => setWorkflowFilter('snoozed')}
                >
                  <Clock size={14} /> {t('alertsHiddenSnoozed', { count: hiddenSnoozedCount.toLocaleString('en-US') })}
                </Button>
              )}
              {hasActiveFilters && (
                <Button type="button" variant="ghost" size="sm" className="h-11 gap-1.5 px-2 text-xs sm:h-7" onClick={resetFilters}>
                  <X size={14} /> {t('alertsClearFilters')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>}

      <div className="space-y-3">
        {alertsContent}
      </div>

      {resolved.length > 0 && (
        <details className="rounded-lg border border-border/50 bg-card">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
            <CheckCircle size={16} className="text-success" />
            {t('alertsResolvedSection')}
            <span className="tabular-nums text-muted-foreground">({resolved.length.toLocaleString('en-US')})</span>
          </summary>
          <div className="max-h-96 divide-y divide-border/40 overflow-y-auto border-t border-border/40">
            {[...resolved].sort(compareAlerts).map((alert) => (
              <div key={alert.id} className="flex items-center gap-3 px-4 py-3">
                <span className="text-muted-foreground" aria-hidden="true">
                  <AlertTypeIcon type={alert.type} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{alert.entityName}</p>
                  <p className="text-xs text-muted-foreground">
                    {getAlertTypeLabel(alert.type)} · {formatAlertDate(alert.dueDate)}
                  </p>
                </div>
                <span className="text-xs font-semibold text-success">{t('alertWorkflowResolved')}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      <ResolveAlertDialog
        alert={resolveDialog}
        note={resolveNote}
        onNoteChange={setResolveNote}
        saving={actionSaving}
        isRTL={isRTL}
        onClose={() => setResolveDialog(null)}
        onConfirm={() => void handleResolve()}
      />

      <DeferAlertDialog
        alert={deferDialog}
        days={deferDays}
        onDaysChange={setDeferDays}
        saving={actionSaving}
        isRTL={isRTL}
        onClose={() => setDeferDialog(null)}
        onConfirm={() => void handleDefer()}
      />

      <AlertWorkflowDialog
        alert={workflowDialog}
        users={assigneesQuery.data ?? []}
        saving={workflowSaving}
        onClose={() => setWorkflowDialog(null)}
        onSave={handleWorkflowSave}
      />
    </div>
  );
};

export default Alerts;
