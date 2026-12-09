import { Suspense, lazy, useState, useCallback, useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { BarChart2, Table2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { useToast } from '@shared/hooks/use-toast';
import { todayISO } from '@shared/lib/formatters';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@shared/hooks/usePermissions';
import { usePagePresence, type PresenceUser } from '@shared/hooks/usePagePresence';
import { PresenceAvatars } from '@shared/components/PresenceAvatars';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { TableToolbarSummary } from '@shared/components/table/TableToolbar';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { payrollChangedForAllMonths } from '@modules/salaries/lib/payrollFreshness';
import { useAuth } from '@app/providers/AuthContext';
import { useRealtimePostgresChanges, REALTIME_TABLES_EMPLOYEES } from '@shared/hooks/useRealtimePostgresChanges';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { runSafe } from '@shared/lib/logger';
import { EmployeeActionsBar } from '@modules/employees/components/EmployeeActionsBar';
import { EmployeeDetailedTable } from '@modules/employees/components/EmployeeTable';
import { useEmployeeActions } from '@modules/employees/hooks/useEmployeeTable';
import { useEmployeesData } from '@modules/employees/hooks/useEmployees';
import { useEmployeeTableView } from '@modules/employees/hooks/useEmployeeTableView';
import { useEmployeeImport } from '@modules/employees/hooks/useEmployeeImport';
import { refreshQueriesAfterEmployeeImport } from '@modules/employees/lib/queryKeys';
import Loading from '@shared/components/Loading';
import {
  EmployeePageDialogs,
  type EmployeeStatusDateDialog,
} from '@modules/employees/components/EmployeePageDialogs';
import { EmployeeKPIs } from '@modules/employees/components/EmployeeKPIs';
import { EmployeeStatusOverview } from '@modules/employees/components/EmployeeStatusOverview';
import {
  type Employee,
} from '@modules/employees/types/employee.types';

const EmployeeProfile = lazy(() => import('@modules/employees/components/EmployeeProfile'));
const AddEmployeeModal = lazy(() => import('@modules/employees/components/AddEmployeeModal'));

/** Minimum time (ms) the page must be hidden before triggering a background refetch. */
const VISIBILITY_REFETCH_DELAY_MS = 90_000;
type EmployeeView = 'table' | 'kpi';

const InlineLoader = ({ minHeightClassName = 'min-h-[260px]' }: Readonly<{ minHeightClassName?: string }>) => (
  <Loading minHeightClassName={minHeightClassName} />
);

function renderPresenceActions(users: PresenceUser[], isAdmin: boolean, label: string) {
  if (users.length === 0) return undefined;

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <PresenceAvatars users={users} isAdmin={isAdmin} />
    </div>
  );
}

/** Full platform replacement also affects assignments and shift/hybrid payroll. */
function useEmployeePagePermissions() {
  const { permissions } = usePermissions('employees');
  const { permissions: appPermissions } = usePermissions('apps');
  const { permissions: salarySchemePermissions } = usePermissions('salary_schemes');
  const canEditPlatforms = appPermissions.can_edit && appPermissions.can_delete
    && salarySchemePermissions.can_edit;
  return { permissions, canEditPlatforms };
}

/** Resolve profiles in query, optimistic, then full-list order. */
function findSelectedEmployee(id: string | null, lists: readonly Employee[][]): Employee | undefined {
  if (!id) return undefined;
  for (const list of lists) {
    const employee = list.find(item => item.id === id);
    if (employee) return employee;
  }
  return undefined;
}

/** KPI profiles use the full list; table profiles honor what the table can show. */
function getVisibleEmployeeProfile(
  id: string | null,
  lists: readonly Employee[][],
  view: EmployeeView,
  tableRows: readonly Employee[],
): Employee | undefined {
  const employee = findSelectedEmployee(id, lists);
  if (!employee) return undefined;
  return view === 'kpi' || tableRows.some((row) => row.id === employee.id) ? employee : undefined;
}

/** Share the same lazy editor lifecycle in the table and profile views. */
function EmployeeEditorDialog({ open, ...props }: Readonly<ComponentProps<typeof AddEmployeeModal> & { open: boolean }>) {
  if (!open) return null;
  return <Suspense fallback={<InlineLoader />}><AddEmployeeModal {...props} /></Suspense>;
}

/** Keep profile edit actions subject to the employee edit permission. */
function EmployeeProfileView({ canEdit, editor, ...props }: Readonly<ComponentProps<typeof EmployeeProfile> & { canEdit: boolean; editor: ReactNode }>) {
  return (
    <Suspense fallback={<InlineLoader minHeightClassName="min-h-[420px]" />}>
      <EmployeeProfile {...props} onEdit={canEdit ? props.onEdit : undefined} />
      {editor}
    </Suspense>
  );
}

/** Apply the page reading direction consistently to loading and loaded views. */
function EmployeePageFrame({ isRTL, ...props }: Readonly<ComponentProps<'div'> & { isRTL: boolean }>) {
  return <div {...props} dir={isRTL ? 'rtl' : 'ltr'} />;
}

/** Coordinate employee data, table actions, and profile navigation. */
const Employees = () => {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  useSystemSettings();
  const { permissions, canEditPlatforms } = useEmployeePagePermissions();
  const { role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const presence = usePagePresence('employees');
  const [data, setData] = useState<Employee[]>([]);
  const {
    allEmployees,
    activeEmployeeIdsInMonth,
    isLoading: loading,
    error: employeesError,
    refetch: refetchEmployees,
  } = useEmployeesData();
  const [activeView, setActiveView] = useState<EmployeeView>(() => (
    searchParams.get('view') === 'kpi' ? 'kpi' : 'table'
  ));
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCommercialRecordsManager, setShowCommercialRecordsManager] = useState(false);
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [deleteEmployee, setDeleteEmployee] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusDateDialog, setStatusDateDialog] = useState<EmployeeStatusDateDialog | null>(null);
  const [statusDate, setStatusDate] = useState<string>(todayISO());
  const [statusDateSaving, setStatusDateSaving] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const tableView = useEmployeeTableView(data, activeEmployeeIdsInMonth);
  const {
    sortField, setSortField, sortDir, setSortDir,
    visibleCols, setVisibleCols, colFilters, setColFilters,
    page, setPage, pageSize, setPageSize,
    uniqueVals, defaultRows, allRows, sourceRows,
    filtered, paginated, totalPages, activeCols, hasActiveFilters,
  } = tableView;

  useRealtimePostgresChanges('employees-page-realtime', REALTIME_TABLES_EMPLOYEES, () => {
    runSafe(refetchEmployees(), '[EmployeesPage] realtime refetch failed');
  });

  const refreshDependentQueries = useCallback(
    () => refreshQueriesAfterEmployeeImport(queryClient),
    [queryClient],
  );
  const refreshPayroll = useCallback(
    () => payrollChangedForAllMonths(queryClient, uid),
    [queryClient, uid],
  );
  const {
    isUploading,
    uploadProgress,
    uploadReport,
    uploadLiveStats,
    setUploadReport,
    runImportFile,
  } = useEmployeeImport({
    canEdit: permissions.can_edit,
    toast,
    refetchEmployees,
    refreshDependentQueries,
  });

  // Mirror the full employee list into local state; the table's optimistic updates
  // are applied on this copy until they are confirmed by a refetch. The table view
  // decides which rows are shown (departed employees only when filtered for).
  useEffect(() => {
    setData(allEmployees ?? []);
  }, [allEmployees]);

  useEffect(() => {
    if (!employeesError) return;
    const message =
      employeesError instanceof Error
        ? employeesError.message
        : t('employeesUnexpectedLoadError');
    toast({ title: t('employeesDataLoadError'), description: message, variant: 'destructive' });
  }, [employeesError, t, toast]);

  useEffect(() => {
    let hiddenAt: number | null = null;
    const minAwayMs = VISIBILITY_REFETCH_DELAY_MS;
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (document.visibilityState !== 'visible' || hiddenAt === null) return;
      const away = Date.now() - hiddenAt;
      hiddenAt = null;
      if (away >= minAwayMs) runSafe(refetchEmployees(), '[EmployeesPage] refetch on wake failed');
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refetchEmployees]);

  const {
    handleSort, saveField, handleSaveStatusWithDate, handleDelete,
    setColFilter, runExportDetailed, runTemplateDownload, runPrintDetailed,
  } = useEmployeeActions({
    data, setData, filtered, sortField, setSortField, sortDir, setSortDir,
    toast, deleteEmployee, setDeleteEmployee, setDeleting,
    setActionLoading,
    statusDateDialog, statusDate, setStatusDateSaving, setStatusDateDialog,
    tableRef, colFilters, setColFilters,
    refreshDependentQueries,
    onStatusChanged: refreshPayroll,
    onPayrollInputChanged: refreshPayroll,
  });

  // Wrappers: reset page when sort/filter changes (avoids double re-render from useEffect)
  const handleSortWithPageReset: typeof handleSort = (...args) => { handleSort(...args); setPage(1); };
  const setColFilterWithPageReset: typeof setColFilter = (...args) => { setColFilter(...args); setPage(1); };

  const isTableLoading = loading;
  const hasNoPaginatedRows = paginated.length === 0;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const handleRowEditStart = useCallback((rowId: string) => { presence.trackRow(rowId); }, [presence.trackRow]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const handleRowEditEnd = useCallback(() => { presence.trackRow(null); }, [presence.trackRow]);

  // KPI lists include employees hidden from the monthly table, so their
  // profiles must resolve from the complete employee list.
  const selectedEmp = getVisibleEmployeeProfile(
    selectedEmployee, [data, allEmployees], activeView, sourceRows,
  );

  const requestedEmployeeId = searchParams.get('employee');

  const handleViewChange = useCallback((view: string) => {
    const nextView: EmployeeView = view === 'kpi' ? 'kpi' : 'table';
    setActiveView(nextView);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('view', nextView);
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!requestedEmployeeId || selectedEmployee === requestedEmployeeId) return;
    if (sourceRows.some((employee) => employee.id === requestedEmployeeId)) {
      setSelectedEmployee(requestedEmployeeId);
    }
  }, [sourceRows, requestedEmployeeId, selectedEmployee]);

  const closeEmployeeProfile = useCallback(() => {
    setSelectedEmployee(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('employee');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const employeeEditor = (
    <EmployeeEditorDialog
      open={showAddModal}
      editEmployee={editEmployee}
      onClose={() => { setShowAddModal(false); setEditEmployee(null); }}
      onSuccess={() => { runSafe(refetchEmployees(), '[EmployeesPage] refetch after save failed'); runSafe(refreshPayroll(), '[EmployeesPage] payroll refresh after save failed'); setShowAddModal(false); setEditEmployee(null); }}
    />
  );

  // ── profile view ──
  if (selectedEmp) {
    return (
      <EmployeeProfileView
        employee={selectedEmp}
        onBack={closeEmployeeProfile}
        canEdit={permissions.can_edit}
        onEdit={(emp) => { setEditEmployee(emp); setShowAddModal(true); }}
        editor={employeeEditor}
      />
    );
  }

  if (employeesError && !loading) {
    return (
      <EmployeePageFrame className="space-y-4" isRTL={isRTL}>
      <div>
        <nav className="page-breadcrumb"><span>{t('home')}</span><span className="page-breadcrumb-sep">/</span><span>{t('employees')}</span></nav>
      </div>
        <QueryErrorRetry
          error={employeesError}
          onRetry={() => { refetchEmployees(); }}
          title={t('employeesLoadError')}
          hint={t('employeesLoadHint')}
        />
      </EmployeePageFrame>
    );
  }

  return (
    <EmployeePageFrame className="space-y-2" isRTL={isRTL}>
      {/* ── Tab switcher ── */}
      <Tabs
        value={activeView}
        onValueChange={handleViewChange}
        className="ds-page-stack"
      >
        <PageHeader
          title={t('employees')}
          breadcrumbs={[t('humanResources'), t('employees')]}
          breadcrumbLabel={t('employeesBreadcrumbLabel')}
          meta={(
            <div className="flex max-w-full flex-wrap items-center gap-2">
              <TableToolbarSummary className="sm:ms-0">
                {t('resultsOfTotal', { filtered: filtered.length, total: sourceRows.length })}
              </TableToolbarSummary>
              <TabsList aria-label={t('employees')} className="w-fit max-w-full">
                <TabsTrigger value="table" className="min-h-11 min-w-0 gap-2 px-3 md:min-h-8">
                  <Table2 size={15} aria-hidden />
                  {t('employeeTable')}
                </TabsTrigger>
                <TabsTrigger value="kpi" className="min-h-11 min-w-0 gap-2 px-3 md:min-h-8">
                  <BarChart2 size={15} aria-hidden />
                  {t('performanceIndicators')}
                </TabsTrigger>
              </TabsList>
            </div>
          )}
          actions={renderPresenceActions(presence.onlineUsers, role === 'admin', t('connectedNow'))}
          className="mb-0 sm:items-center"
        />

      {/* ── KPI tab ── */}
      <TabsContent value="kpi" className="mt-0">
        <EmployeeKPIs allEmployees={allEmployees} onSelectEmployee={setSelectedEmployee} />
      </TabsContent>

      {/* ── Table tab ── */}
      <TabsContent value="table" className="mt-0 space-y-2">
      <EmployeeStatusOverview
        employees={defaultRows}
        allEmployees={allRows}
        statusFilter={colFilters.status ?? 'all'}
        onStatusChange={(status) => setColFilterWithPageReset('status', status)}
      />
      <EmployeeActionsBar
        actionLoading={actionLoading || isUploading}
        permissions={permissions}
        onExport={runExportDetailed}
        onDownloadTemplate={runTemplateDownload}
        onPrint={runPrintDetailed}
        onImportFile={runImportFile}
        visibleCols={visibleCols}
        setVisibleCols={setVisibleCols}
        onAddEmployee={() => { setEditEmployee(null); setShowAddModal(true); }}
        onManageCommercialRecords={() => setShowCommercialRecordsManager(true)}
        isUploading={isUploading}
        uploadReport={uploadReport}
        setUploadReport={setUploadReport}
        uploadProgress={uploadProgress}
        uploadLiveStats={uploadLiveStats}
        hasActiveFilters={hasActiveFilters}
        colFilters={colFilters}
        setColFilter={setColFilterWithPageReset}
        setColFilters={setColFilters}
      />

      <EmployeeDetailedTable
        canEditPlatforms={canEditPlatforms}
        activeCols={activeCols}
        colFilters={colFilters}
        sortField={sortField}
        sortDir={sortDir}
        handleSort={handleSortWithPageReset}
        paginated={paginated}
        filteredCount={filtered.length}
        loading={isTableLoading}
        hasNoPaginatedRows={hasNoPaginatedRows}
        page={page}
        setPage={setPage}
        pageSize={pageSize}
        setPageSize={setPageSize}
        totalPages={totalPages}
        saveField={saveField}
        setSelectedEmployee={setSelectedEmployee}
        setEditEmployee={setEditEmployee}
        setShowAddModal={setShowAddModal}
        setDeleteEmployee={setDeleteEmployee}
        setStatusDateDialog={setStatusDateDialog}
        setStatusDate={setStatusDate}
        permissions={permissions}
        uniqueVals={uniqueVals}
        setColFilter={setColFilterWithPageReset}
        tableRef={tableRef}
        presenceActiveRows={presence.activeRows}
        onRowEditStart={handleRowEditStart}
        onRowEditEnd={handleRowEditEnd}
      />

      {/* Modals */}
      {employeeEditor}

      <EmployeePageDialogs
        isRTL={isRTL}
        showCommercialRecordsManager={showCommercialRecordsManager}
        setShowCommercialRecordsManager={setShowCommercialRecordsManager}
        deleteEmployee={deleteEmployee}
        setDeleteEmployee={setDeleteEmployee}
        deleting={deleting}
        onDelete={handleDelete}
        statusDateDialog={statusDateDialog}
        setStatusDateDialog={setStatusDateDialog}
        statusDate={statusDate}
        setStatusDate={setStatusDate}
        statusDateSaving={statusDateSaving}
        onSaveStatusDate={handleSaveStatusWithDate}
      />
      </TabsContent>
      </Tabs>

    </EmployeePageFrame>
  );
};

export default Employees;
