import { useTranslation } from 'react-i18next';
import type React from 'react';
import { Suspense, lazy, useState, useMemo, useEffect, useRef, useCallback, useDeferredValue } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { useToast } from '@shared/hooks/use-toast';
import { useAppColors } from '@shared/hooks/useAppColors';
import { useAuth } from '@app/providers/AuthContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { useLanguage } from '@app/providers/LanguageContext';
import type { PricingRule } from '@services/salaryService';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Loading from '@shared/components/Loading';
import { CardErrorBoundary } from '@shared/components/CardErrorBoundary';
import { Button } from '@shared/components/ui/button';
import { toast as sonnerToast } from '@shared/components/ui/sonner';

import { SalarySchemeSelector } from '@modules/salaries/components/SalarySchemeSelector';
import { useSalaryFilteredRows } from '@modules/salaries/hooks/useSalaryTable';
import { useSalaryActions } from '@modules/salaries/hooks/useSalaryActions';
import { useBatchPdfExport } from '@modules/salaries/hooks/useBatchPdfExport';
import { SalaryMonthSelector, SalarySummaryCards } from '@modules/salaries/components/SalaryMonthSelector';
import { SalaryActionsBar, BatchProgressBar } from '@modules/salaries/components/SalaryActionsBar';
import { SalaryTable } from '@modules/salaries/components/SalaryTable';
import { buildSalaryTableColumns } from '@modules/salaries/lib/salaryTableColumns';
import { useSalaryColumnVisibility } from '@modules/salaries/hooks/useSalaryColumnVisibility';

// Phase-5 extracted hooks
import { useSalaryData } from '@modules/salaries/hooks/useSalaryData';
import { useWpsExport } from '@modules/salaries/hooks/useWpsExport';
import { WpsExportDialog } from '@modules/salaries/components/WpsExportDialog';
import { useSalaryDraft } from '@modules/salaries/hooks/useSalaryDraft';

import { months } from '@modules/salaries/lib/salaryMonths';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import { loadExcelJS } from '@modules/salaries/lib/salaryPdfLoaders';
import type { SalaryRow, SchemeData, SortDir } from '@modules/salaries/types/salary.types';
import type JSZip from 'jszip';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { useUrlParamState } from '@shared/hooks/useUrlParamState';
import { usePersistentState } from '@shared/hooks/usePersistentState';
import { salarySlipSettingsKey, salarySlipTemplateService } from '@services/salarySlipTemplateService';
import {
  getSalarySlipPayrollStatus,
  type SalarySlipPayrollDeliveryStatus,
} from '@services/telegramService';
import { ServerFunctionError } from '@services/serverFunction';

const PayslipModal = lazy(() =>
  import('@modules/salaries/components/PayslipModal').then((module) => ({
    default: module.PayslipModal,
  })),
);
const SalaryCardsView = lazy(() =>
  import('@modules/salaries/components/SalaryCardsView').then((module) => ({
    default: module.SalaryCardsView,
  })),
);
const SalaryDetailDialog = lazy(() =>
  import('@modules/salaries/components/SalarySlipModal').then((module) => ({
    default: module.SalaryDetailDialog,
  })),
);
const SalarySlipTelegramSendPanel = lazy(() =>
  import('@modules/salaries/components/SalarySlipTelegramSendPanel').then((module) => ({
    default: module.SalarySlipTelegramSendPanel,
  })),
);
const SalarySlipTelegramDeliveryDialog = lazy(() =>
  import('@modules/salaries/components/SalarySlipTelegramDeliveryDialog').then((module) => ({
    default: module.SalarySlipTelegramDeliveryDialog,
  })),
);

const InlineLoader = ({ minHeightClassName = 'min-h-[220px]' }: Readonly<{ minHeightClassName?: string }>) => (
  <Loading minHeightClassName={minHeightClassName} />
);

// ─────────────────────────────────────────────────────────────────────────────
const Salaries = () => {
  const { t: tr } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { enabled: _enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions } = usePermissions('salaries');
  const { projectName } = useSystemSettings();
  const { apps: appColorsList } = useAppColors();
  const { selectedMonth } = useTemporalContext();
  const queryClient = useQueryClient();
  const { data: salarySlipTemplate = null } = useQuery({
    queryKey: salarySlipSettingsKey(uid),
    queryFn: () => salarySlipTemplateService.getDefault(),
    enabled: _enabled,
    staleTime: 5 * 60_000,
  });

  // ── UI-only state (local to the page) ────────────────────────────────────
  const [rows, setRows] = useState<SalaryRow[]>([]);
  const [rowsMonth, setRowsMonth] = useState<string | null>(null);
  const [empPlatformScheme, setEmpPlatformScheme] = useState<Record<string, Record<string, SchemeData | null>>>({});
  const [salaryMeta, setSalaryMeta] = useState<{
    appsWithoutScheme: string[];
    appsWithoutPricingRules: string[];
    appIdByName: Record<string, string>;
    pricingRulesByAppId: Record<string, PricingRule[]>;
  }>({ appsWithoutScheme: [], appsWithoutPricingRules: [], appIdByName: {}, pricingRulesByAppId: {} });

  const [search, setSearch] = useUrlParamState('search');
  const [statusFilter, setStatusFilter] = useUrlParamState('status', 'all');
  // cityFilter is not exposed in the UI yet — kept as constant for future use
  const cityFilter = 'all';
  const [payslipRow, setPayslipRow] = useState<SalaryRow | null>(null);
  const [salaryActionLoading, setSalaryActionLoading] = useState(false);
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [tableZoom, setTableZoom] = usePersistentState<number>(
    'salary-table-zoom-level',
    80,
    (v): v is number => typeof v === 'number' && v >= 50 && v <= 150
  );
  const [editingCell, setEditingCell] = useState<{ rowId: string; platform: string } | null>(null);
  const [employeeFieldSaving, setEmployeeFieldSaving] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<SalaryRow | null>(null);
  const [telegramSlipSendOpen, setTelegramSlipSendOpen] = useState(false);
  const [telegramSlipEmployeeId, setTelegramSlipEmployeeId] = useState<string | undefined>();
  const [telegramDeliveryDetail, setTelegramDeliveryDetail] = useState<{ employeeId: string; employeeName: string } | null>(null);

  const { data: telegramSlipStatuses, refetch: refetchTelegramSlipStatuses } = useQuery({
    queryKey: ['salary-slip-telegram-status', uid, selectedMonth],
    // A 403 means this user lacks the explicit Telegram permission the server checks;
    // treat it as "no delivery status" rather than an error that refetches on every focus.
    queryFn: async () => {
      try {
        return await getSalarySlipPayrollStatus({ monthYear: selectedMonth });
      } catch (err) {
        if (err instanceof ServerFunctionError && err.status === 403) return null;
        throw err;
      }
    },
    enabled: _enabled && permissions.can_view,
    staleTime: 5 * 60_000,
  });
  const telegramDeliveryStatusByEmployee = useMemo<Record<string, SalarySlipPayrollDeliveryStatus>>(
    () => Object.fromEntries(
      (telegramSlipStatuses?.rows ?? []).map((row) => [row.employee_id, row.delivery_status]),
    ),
    [telegramSlipStatuses],
  );

  // Batch PDF state — grouped to reduce individual useState calls
  const [batch, setBatch] = useState<{ queue: SalaryRow[]; index: number; zip: JSZip | null; month: string }>({
    queue: [], index: 0, zip: null, month: '',
  });
  const batchQueue = batch.queue;
  const batchIndex = batch.index;
  const batchZip = batch.zip;
  const batchMonth = batch.month;
  // Stable setters — useCallback with [] deps so children don't re-render on every page render
  const setBatchQueue = useCallback((v: React.SetStateAction<SalaryRow[]>) =>
    setBatch((b) => ({ ...b, queue: typeof v === 'function' ? v(b.queue) : v })), []);
  const setBatchIndex = useCallback((v: React.SetStateAction<number>) =>
    setBatch((b) => ({ ...b, index: typeof v === 'function' ? v(b.index) : v })), []);
  const setBatchZip = useCallback((v: React.SetStateAction<JSZip | null>) =>
    setBatch((b) => ({ ...b, zip: typeof v === 'function' ? v(b.zip) : v })), []);
  const setBatchMonth = useCallback((v: string) => setBatch((b) => ({ ...b, month: v })), []);

  const salaryToolbarImportRef = useRef<HTMLInputElement | null>(null);

  // ── Draft key ─────────────────────────────────────────────────────────────
  const salariesDraftKey = useMemo(
    () => `salaries:draft:${user?.id || 'anon'}:${selectedMonth}`,
    [user?.id, selectedMonth],
  );

  // ── Data fetching (Two-phase React Query + placeholder cache) ────────────
  // Phase 1 (~1-2s): fetches context data → table appears
  // Phase 2 (~2-3s): fetches preview RPC in background → numbers update silently
  // Placeholder: when switching months, previous month rows show instantly
  const {
    hydratedRows,
    appNameToId,
    rulesMap: pricingRulesByAppId,
    appsWithoutScheme,
    appsWithoutPricingRules,
    builtEmpPlatformScheme,
    previewBackendError,
    isLoading: loadingData,
    hasHydratedData,
    isShowingPlaceholder,
    isRefreshingPreview,
    error: salaryDataError,
  } = useSalaryData({ selectedMonth, salariesDraftKey });

  // Sync fetched data into local state when React Query resolves.
  // Runs on phase1 finish AND phase2 finish (rows update silently with preview).
  // rows lives in local state so useSalaryActions can mutate it (dirty/approve/etc.)
  //
  // NOTE (ISSUE #7): rows in local state is intentional — useSalaryActions needs
  // setRows for optimistic order-entry and approve mutations. A full migration to
  // queryClient.setQueryData would require threading the fullDataKey through every
  // action hook. For now the ref guard below keeps the stale-data window minimal,
  // and dirty-row preservation prevents query refreshes from overwriting in-progress edits.
  const lastHydratedRowsRef = useRef<typeof hydratedRows | null>(null);
  const lastHydratedMonthRef = useRef<string | null>(null);
  useEffect(() => {
    if (!loadingData && hasHydratedData && (hydratedRows !== lastHydratedRowsRef.current || selectedMonth !== lastHydratedMonthRef.current)) {
      lastHydratedRowsRef.current = hydratedRows;
      lastHydratedMonthRef.current = selectedMonth;
      setRowsMonth(selectedMonth);

      // Preserve any rows the user has already edited (isDirty=true).
      // When a realtime or phase-2 refresh arrives, non-dirty rows update
      // immediately; dirty rows keep the user's local edits until they approve.
      setRows((prev) => {
        const dirtyById = new Map(
          (rowsMonth === selectedMonth ? prev : []).filter((r) => r.isDirty).map((r) => [r.id, r]),
        );
        if (dirtyById.size === 0) return hydratedRows;
        return hydratedRows.map((fresh) => dirtyById.get(fresh.id) ?? fresh);
      });

      setEmpPlatformScheme(builtEmpPlatformScheme);
      setSalaryMeta({
        appIdByName: appNameToId,
        pricingRulesByAppId,
        appsWithoutPricingRules,
        appsWithoutScheme,
      });
    }
  }, [loadingData, hasHydratedData, hydratedRows, selectedMonth, rowsMonth, builtEmpPlatformScheme, appNameToId, pricingRulesByAppId, appsWithoutPricingRules, appsWithoutScheme]);

  // Show fetch error inline (phase 1 errors only — phase 2 errors show inline already)
  // Toast removed — inline error card is more reliable and visible
  const showSalaryDataError = !!salaryDataError && !loadingData;

  // ── Draft auto-save (extracted hook) ─────────────────────────────────────
  useSalaryDraft({
    rows,
    loadingData,
    selectedMonth,
    rowsMonth,
    salariesDraftKey,
    userId: user?.id,
  });

  // ── Platform colors & metadata ────────────────────────────────────────────
  const platformMeta = useMemo(() => {
    const newColors: Record<string, { header: string; headerText: string; cellBg: string; valueColor: string; focusBorder: string }> = {};
    const newPlatforms: string[] = [];
    const newCustomCols: Record<string, import('@shared/hooks/useAppColors').CustomColumn[]> = {};
    appColorsList
      .filter((a) => a.is_active)
      .forEach((app) => {
        newPlatforms.push(app.name);
        newColors[app.name] = {
          header: app.brand_color,
          headerText: app.text_color,
          cellBg: `${app.brand_color}18`,
          valueColor: app.brand_color,
          focusBorder: app.brand_color,
        };
        newCustomCols[app.name] = app.custom_columns || [];
      });
    return { platforms: newPlatforms, platformColors: newColors, appCustomColumns: newCustomCols };
  }, [appColorsList]);
  const platforms = platformMeta.platforms;
  const platformColors = platformMeta.platformColors;
  const appCustomColumns = platformMeta.appCustomColumns;
  const columnDefinitions = useMemo(
    () => buildSalaryTableColumns(platforms, appCustomColumns),
    [platforms, appCustomColumns],
  );
  const columnVisibility = useSalaryColumnVisibility(user?.id, columnDefinitions);

  // Convenience destructures from salaryMeta
  const appIdByName = salaryMeta.appIdByName;
  const appsWithoutPricingRulesDeduped = useMemo(
    () => salaryMeta.appsWithoutPricingRules.filter((n) => !salaryMeta.appsWithoutScheme.includes(n)),
    [salaryMeta.appsWithoutPricingRules, salaryMeta.appsWithoutScheme],
  );

  // ── Filtered rows + computed columns ─────────────────────────────────────
  // The search input stays bound to `search` (instant typing); filtering, the
  // table and totals follow a deferred copy so keystrokes are never blocked.
  const deferredSearch = useDeferredValue(search);
  const { filtered, computeRow } = useSalaryFilteredRows(
    rows, deferredSearch, statusFilter, cityFilter, sortField, sortDir, platforms,
  );

  // ── Actions ───────────────────────────────────────────────────────────────
  const actions = useSalaryActions({
    rows, setRows, filtered, computeRow, selectedMonth, platforms, platformColors,
    toast: sonnerToast, uid, queryClient, projectName,
    payslipRow, setPayslipRow,
    sortField, setSortField, sortDir, setSortDir,
    salaryActionLoading, setSalaryActionLoading,
    setBatchQueue, setBatchIndex, setBatchZip, setBatchMonth,
    salaryToolbarImportRef, employeeFieldSaving, setEmployeeFieldSaving,
    appIdByName, pricingRulesByAppId: salaryMeta.pricingRulesByAppId, empPlatformScheme,
    setDetailRow,
    columnDefinitions,
    visibleColumnIds: columnVisibility.visibleColumnIds,
    appCustomColumns,
  });

  const wps = useWpsExport({
    filtered, computeRow, selectedMonth, companyName: projectName, toast: sonnerToast,
  });

  // FIX M5: useMemo so totalNet isn't recomputed on every render cycle
  const totalNet = useMemo(
    () => filtered.reduce((s, r) => s + computeRow(r).netSalary, 0),
    [filtered, computeRow],
  );
  // Memoized — avoids re-filtering on every render when nothing changed
  // Rows with nothing to pay (admin staff without a configured salary, riders with
  // no activity) are skipped by "approve all" anyway, so they must not inflate the
  // number printed on that button.
  const pendingCount = useMemo(
    () => filtered.filter((r) => (r.status === 'pending' || r.isDirty) && computeRow(r).netSalary > 0).length,
    [filtered, computeRow],
  );

  // ── Batch ZIP export ──────────────────────────────────────────────────────
  useBatchPdfExport({
    batchQueue, batchIndex, batchZip, selectedMonth, projectName, template: salarySlipTemplate,
    setBatchQueue, setBatchIndex, setBatchZip, toast,
  });

  const monthLabel = months.find((m) => m.v === selectedMonth)?.l || selectedMonth;
  const visibleTelegramDeliveryStatusByEmployee = useMemo(
    () => (isShowingPlaceholder ? {} : telegramDeliveryStatusByEmployee),
    [isShowingPlaceholder, telegramDeliveryStatusByEmployee],
  );

  const renderDeliveryAndDetailDialogs = () => (
    <>
      {telegramSlipSendOpen && (
        <Suspense fallback={<InlineLoader />}>
          <SalarySlipTelegramSendPanel
            open={telegramSlipSendOpen}
            onOpenChange={setTelegramSlipSendOpen}
            rows={rows}
            selectedMonth={selectedMonth}
            monthLabel={monthLabel}
            projectName={projectName}
            template={salarySlipTemplate}
            initialEmployeeId={telegramSlipEmployeeId}
            onDeliveryChange={() => { void refetchTelegramSlipStatuses(); }}
          />
        </Suspense>
      )}

      {telegramDeliveryDetail && (
        <Suspense fallback={<InlineLoader />}>
          <SalarySlipTelegramDeliveryDialog
            employeeId={telegramDeliveryDetail.employeeId}
            employeeName={telegramDeliveryDetail.employeeName}
            monthYear={selectedMonth}
            onClose={() => setTelegramDeliveryDetail(null)}
          />
        </Suspense>
      )}

      {detailRow && (
        <Suspense fallback={<InlineLoader />}>
          <SalaryDetailDialog
            detailRow={detailRow}
            computeRow={computeRow}
            platforms={platforms}
            platformColors={platformColors}
            appCustomColumns={appCustomColumns}
            selectedMonth={selectedMonth}
            monthLabel={monthLabel}
            setDetailRow={setDetailRow}
            setPayslipRow={setPayslipRow}
          />
        </Suspense>
      )}
    </>
  );

  const renderPayslip = () => (
    <>
      {payslipRow && (
        <Suspense fallback={<InlineLoader />}>
          <PayslipModal
            row={payslipRow}
            selectedMonth={selectedMonth}
            companyName={projectName}
            canApprove={permissions.can_approve === true}
            approvalPending={actions.pendingRowOperations[payslipRow.id] !== undefined || actions.approveAllPending}
            template={salarySlipTemplate}
            canSendTelegram={permissions.can_edit && !loadingData && !isShowingPlaceholder}
            telegramDeliveryStatus={visibleTelegramDeliveryStatusByEmployee[payslipRow.employeeId]}
            onClose={() => setPayslipRow(null)}
            onApprove={() => { void actions.approveRow(payslipRow.id); }}
            onSendTelegram={() => {
              setTelegramSlipEmployeeId(payslipRow.employeeId);
              setPayslipRow(null);
              setTelegramSlipSendOpen(true);
            }}
            onViewTelegramDelivery={() => {
              setTelegramDeliveryDetail({ employeeId: payslipRow.employeeId, employeeName: payslipRow.employeeName });
              setPayslipRow(null);
            }}
          />
        </Suspense>
      )}
    </>
  );

  const renderSalaryWorkspace = () => (
    <>
      <SalarySchemeSelector
        appsWithoutScheme={salaryMeta.appsWithoutScheme}
        appsWithoutPricingRulesDeduped={appsWithoutPricingRulesDeduped}
        settingsHref="/salary-schemes"
      />

      <SalaryActionsBar
        search={search}
        setSearch={setSearch}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        viewMode={viewMode}
        setViewMode={setViewMode}
        pendingCount={pendingCount}
        canEdit={permissions.can_edit}
        canApprove={permissions.can_approve === true}
        approveAll={actions.approveAll}
        approveAllPending={actions.approveAllPending}
        salaryActionLoading={salaryActionLoading}
        salaryToolbarImportRef={salaryToolbarImportRef}
        onSalaryToolbarImportChange={actions.onSalaryToolbarImportChange}
        runExportExcel={actions.runExportExcel}
        downloadSalaryTemplate={actions.downloadSalaryTemplate}
        openSalaryToolbarImport={actions.openSalaryToolbarImport}
        runPrintTable={actions.runPrintTable}
        startBatchZipExport={actions.startBatchZipExport}
        batchQueue={batchQueue}
        batchIndex={batchIndex}
        openWpsDialog={wps.openWpsDialog}
        loadXlsx={() => { void loadExcelJS(); }}
        onOpenTelegramSlipSend={() => {
          setTelegramSlipEmployeeId(undefined);
          setTelegramSlipSendOpen(true);
        }}
        telegramSlipSendDisabled={loadingData || isShowingPlaceholder || !permissions.can_edit}
        columnDefinitions={columnDefinitions}
        visibleColumnIds={columnVisibility.visibleColumnIds}
        isRTL={isRTL}
        onColumnVisibilityChange={columnVisibility.setColumnVisible}
        onShowAllColumns={columnVisibility.showAll}
        onResetColumns={columnVisibility.reset}
        zoomLevel={tableZoom}
        onZoomChange={setTableZoom}
      />

      <BatchProgressBar
        batchQueue={batchQueue}
        batchIndex={batchIndex}
        batchMonth={batchMonth}
      />

      <WpsExportDialog
        open={wps.dialogOpen}
        onOpenChange={wps.setDialogOpen}
        loading={wps.previewLoading}
        downloading={wps.downloading}
        preview={wps.preview}
        onDownload={wps.downloadWps}
      />

      {viewMode === 'cards' && (
        <Suspense fallback={<InlineLoader />}>
          <SalaryCardsView
            loadingData={loadingData}
            filtered={filtered}
            computeRow={computeRow}
            approveRow={actions.approveRow}
            pendingRowOperations={actions.pendingRowOperations}
            approveAllPending={actions.approveAllPending}
            markAsPaid={actions.markAsPaid}
            setPayslipRow={setPayslipRow}
            telegramDeliveryStatusByEmployee={visibleTelegramDeliveryStatusByEmployee}
            canApprove={permissions.can_approve === true}
            canPay={permissions.can_pay === true}
          />
        </Suspense>
      )}

      {viewMode === 'table' && (
        <SalaryTable
          loadingData={loadingData}
          rows={rows}
          filtered={filtered}
          computeRow={computeRow}
          platforms={platforms}
          platformColors={platformColors}
          appCustomColumns={appCustomColumns}
          columnDefinitions={columnDefinitions}
          visibleColumnIds={columnVisibility.visibleColumnIds}
          empPlatformScheme={empPlatformScheme}
          sortField={sortField}
          sortDir={sortDir}
          handleSort={actions.handleSort}
          updateRow={actions.updateRow}
          updatePlatformOrders={actions.updatePlatformOrders}
          approveRow={actions.approveRow}
          unapproveRow={actions.unapproveRow}
          pendingRowOperations={actions.pendingRowOperations}
          approveAllPending={actions.approveAllPending}
          markAsPaid={actions.markAsPaid}
          editingCell={editingCell}
          setEditingCell={setEditingCell}
          setPayslipRow={setPayslipRow}
          telegramDeliveryStatusByEmployee={visibleTelegramDeliveryStatusByEmployee}
          persistEmployeePaymentMethod={actions.persistEmployeePaymentMethod}
          employeeFieldSaving={employeeFieldSaving}
          openEmployeeDetail={actions.openEmployeeDetail}
          canApprove={permissions.can_approve === true}
          canPay={permissions.can_pay === true}
          isRTL={isRTL}
          zoomLevel={tableZoom}
          onZoomChange={setTableZoom}
        />
      )}
    </>
  );

  const renderSummary = () => (
    <>
      <SalarySummaryCards
        totalNet={totalNet}
        platforms={platforms}
        platformColors={platformColors}
        filtered={filtered}
        computeRow={computeRow}
        loading={loadingData && filtered.length === 0}
      />

      <CardErrorBoundary title={tr('pageUiPreviewBoundaryError')}>
        {previewBackendError && (
          <div className="flex items-center gap-3 bg-destructive/10 border border-destructive/30 rounded-xl px-4 py-3">
            <AlertTriangle size={18} className="text-destructive flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">{tr('pageUiSalaryPreviewError')}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {tr('pageUiPreviewSourcesFailed')} {previewBackendError}
              </p>
            </div>
            {/* FIX #8: retry button for phase 2 preview failures */}
            <Button variant="ghost"
              type="button"
              className="flex-shrink-0 text-xs font-medium text-destructive hover:underline px-3 py-1.5 rounded-lg border border-destructive/30 hover:bg-destructive/10 transition-colors"
              onClick={() => {
                queryClient.invalidateQueries({
                  queryKey: salaryQueryKeys.preview(uid, selectedMonth),
                });
              }}
            >
              {tr('pageUiRetry')}
            </Button>
          </div>
        )}
      </CardErrorBoundary>
    </>
  );

  const renderLoadFeedback = () => (
    <>
      {/* Phase 1 load failure — inline error card */}
      <CardErrorBoundary title={tr('pageUiBaseSalaryError')}>
        {showSalaryDataError && (
          <div className="flex items-center gap-3 bg-destructive/10 border border-destructive/30 rounded-xl px-4 py-3">
            <AlertTriangle size={18} className="text-destructive flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">{tr('pageUiSalaryLoadError')}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {salaryDataError?.message || tr('pageUiSalaryUnexpectedError')}
              </p>
            </div>
            <Button variant="ghost"
              type="button"
              className="flex-shrink-0 text-xs font-medium text-destructive hover:underline px-3 py-1.5 rounded-lg border border-destructive/30 hover:bg-destructive/10 transition-colors"
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: salaryQueryKeys.context(uid, selectedMonth) });
              }}
            >
              {tr('pageUiRetry')}
            </Button>
          </div>
        )}
      </CardErrorBoundary>

      {/* Placeholder banner — shown when previous month's data is displayed while new month loads */}
      {isShowingPlaceholder && (
        <div className="flex items-center gap-3 bg-warning/10 border border-warning/30 rounded-xl px-4 py-3 ">
          <Clock size={16} className="text-warning flex-shrink-0 animate-pulse" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground ">
              {tr('pageUiLoadingSalaryMonth', { month: monthLabel })}
            </p>
            <p className="text-xs text-warning mt-0.5">
              {tr('pageUiPreviousMonthWarning')}
            </p>
          </div>
          <div className="flex-shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-foreground ">
              <span className="h-2 w-2 rounded-full bg-warning animate-ping" />{' '}
              {tr('pageUiLoadingNow')}
            </span>
          </div>
        </div>
      )}
    </>
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Breadcrumb is rendered inside SalaryMonthSelector — no duplicate here */}

      <CardErrorBoundary title={tr('pageUiMonthSelectorError')}>
        <SalaryMonthSelector
          loadingData={loadingData}
          previewBackendError={previewBackendError}
          isRefreshingPreview={isRefreshingPreview}
        />
      </CardErrorBoundary>

      {renderLoadFeedback()}

      {renderSummary()}

      {renderSalaryWorkspace()}

      {renderPayslip()}

      {renderDeliveryAndDetailDialogs()}
    </div>
  );
};

export default Salaries;
