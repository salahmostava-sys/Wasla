
import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ClipboardCopy,
  RefreshCw,
} from 'lucide-react';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { useToast } from '@shared/hooks/use-toast';
import { addDays, format } from 'date-fns';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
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
import { AlertsSummaryCards } from '@modules/alerts/components/AlertsSummaryCards';
import { ResolveAlertDialog } from '@modules/alerts/components/ResolveAlertDialog';
import {
  DeferAlertDialog,
  MAX_DEFER_DAYS,
  MIN_DEFER_DAYS,
  parseDeferDays,
} from '@modules/alerts/components/DeferAlertDialog';
import {
  calculateAlertStats,
  countHiddenSnoozedAlerts,
  getResidencyCostCardForAlerts,
  compareAlerts,
  filterAlerts,
  formatAlertDate,
  getAlertCost,
  getCommercialRecords,
  getStatsFilters,
  getWorkflowTarget,
  hasActiveAlertFilters,
  isAlertAttentionFilter,
  isAlertSeverityFilter,
  isAlertTypeFilter,
  isAlertWorkflowFilter,
  isSnoozeHidden,
  type AlertFilters,
} from '@modules/alerts/lib/alertsViewModel';
import { DateRangeField } from '@shared/components/DateRangeField';
import {
  buildAlertsWorkflowSummary,
  downloadAlertsTemplate,
  exportAlertsWorkbook,
  printAlertsReport,
} from '@modules/alerts/lib/alertsReports';
import {
  ALERTS_PAGE_SIZE,
  AlertsFiltersBar,
  AlertsListContent,
  ResolvedAlertsList,
} from '@modules/alerts/components/AlertsPageSections';

/** مهلة قبل تمديد أفق الاستعلام: مدى التاريخ جزء من مفتاح الاستعلام، فكل تعديل يعيد جلب ثمانية استعلامات. */
const HORIZON_DEBOUNCE_MS = 600;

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

  const handlePrint = () => printAlertsReport(visibleAlerts, t, isRTL);
  const handleExport = () => exportAlertsWorkbook(visibleAlerts, t);
  const handleDownloadTemplate = () => downloadAlertsTemplate(visibleAlerts, t);

  const copyWorkflowSummary = async () => {
    try {
      await navigator.clipboard.writeText(buildAlertsWorkflowSummary(visibleAlerts, t));
      toast({ title: t('alertsSummaryCopiedToast') });
    } catch (error) {
      toast({ title: t('alertsSummaryCopyErrorTitle'), description: getErrorMessage(error), variant: 'destructive' });
    }
  };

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
              <span className="text-xs text-muted-foreground" role="status">{t('alertsRefreshing')}</span>
            )}
            <div className="w-full min-w-0 sm:w-auto" title={t('alertsDateRangeHint')}>
              <DateRangeField
                from={dueDateFrom}
                to={dueDateTo}
                onChange={({ from, to }) => { setDueDateFrom(from); setDueDateTo(to); }}
                className="w-full sm:w-[26rem]"
                editable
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
                  <DropdownMenuItem onClick={() => void copyWorkflowSummary()} className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer">
                    <ClipboardCopy size={14} className="text-muted-foreground shrink-0" />
                    <span>{t('alertsCopySummary')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={alertsQuery.isFetching} onClick={() => alertsQuery.refetch().catch(() => {})} className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer">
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

      {hasLoadedAlerts && (
        <AlertsFiltersBar
          search={search}
          onSearchChange={setSearch}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          severityFilter={severityFilter}
          onSeverityFilterChange={setSeverityFilter}
          workflowFilter={workflowFilter}
          onWorkflowFilterChange={setWorkflowFilter}
          attentionFilter={attentionFilter}
          onAttentionFilterChange={setAttentionFilter}
          commercialRecords={commercialRecords}
          crFilter={crFilter}
          onCrFilterChange={setCrFilter}
          shownCount={filtered.length}
          totalCount={activeAlertsCount}
          hiddenSnoozedCount={hiddenSnoozedCount}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />
      )}

      <div className="space-y-3">
        <AlertsListContent
          isLoading={alertsQuery.isLoading}
          loadFailed={alertsQuery.isError && !hasLoadedAlerts}
          isEmpty={filtered.length === 0}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
          pagedAlerts={pagedAlerts}
          totalVisible={visibleAlerts.length}
          hiddenByPagingCount={hiddenByPagingCount}
          onShowMore={showMoreAlerts}
          canEdit={permissions.can_edit}
          onManage={setWorkflowDialog}
          onDefer={setDeferDialog}
          onResolve={setResolveDialog}
        />
      </div>

      <ResolvedAlertsList resolved={resolved} />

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
