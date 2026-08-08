import { Suspense, lazy, useState, useCallback, useEffect, useRef } from 'react';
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
import { usePagePresence } from '@shared/hooks/usePagePresence';
import { PresenceAvatars } from '@shared/components/PresenceAvatars';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useAuth } from '@app/providers/AuthContext';
import { useRealtimePostgresChanges, REALTIME_TABLES_EMPLOYEES } from '@shared/hooks/useRealtimePostgresChanges';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { isEmployeeVisibleInMonth } from '@shared/lib/employeeVisibility';
import { runSafe } from '@shared/lib/logger';
import { EmployeeActionsBar } from '@modules/employees/components/EmployeeActionsBar';
import { EmployeeDetailedTable } from '@modules/employees/components/EmployeeTable';
import { useEmployeeActions } from '@modules/employees/hooks/useEmployeeTable';
import { useEmployeesData } from '@modules/employees/hooks/useEmployees';
import { useEmployeeTableView } from '@modules/employees/hooks/useEmployeeTableView';
import Loading from '@shared/components/Loading';
import {
  EmployeePageDialogs,
  type EmployeeStatusDateDialog,
} from '@modules/employees/components/EmployeePageDialogs';
import { EmployeeKPIs } from '@modules/employees/components/EmployeeKPIs';
import {
  type Employee,
  type UploadReport, type UploadLiveStats,
} from '@modules/employees/types/employee.types';

const EmployeeProfile = lazy(() => import('@modules/employees/components/EmployeeProfile'));
const EmployeeFormModal = lazy(() =>
  import('@modules/employees/components/EmployeeFormModal').then((module) => ({
    default: module.EmployeeFormModal,
  })),
);

/** Minimum time (ms) the page must be hidden before triggering a background refetch. */
const VISIBILITY_REFETCH_DELAY_MS = 90_000;
type EmployeeView = 'table' | 'kpi';

const InlineLoader = ({ minHeightClassName = 'min-h-[260px]' }: Readonly<{ minHeightClassName?: string }>) => (
  <Loading minHeightClassName={minHeightClassName} />
);

const Employees = () => {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  useAuthQueryGate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  useSystemSettings();
  const { permissions } = usePermissions('employees');
  const { role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const presence = usePagePresence('employees');
  const [data, setData] = useState<Employee[]>([]);
  const {
    employees: employeesData,
    allEmployees: allEmployeesData,
    activeEmployeeIdsInMonth,
    isLoading: loading,
    error: employeesError,
    refetch: refetchEmployees,
  } = useEmployeesData();
  const [activeView, setActiveView] = useState<EmployeeView>('table');
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCommercialRecordsManager, setShowCommercialRecordsManager] = useState(false);
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [deleteEmployee, setDeleteEmployee] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const uploadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [uploadReport, setUploadReport] = useState<UploadReport | null>(null);
  const [uploadLiveStats, setUploadLiveStats] = useState<UploadLiveStats>({
    processedNames: 0, totalNames: 0, currentName: '',
  });
  const [statusDateDialog, setStatusDateDialog] = useState<EmployeeStatusDateDialog | null>(null);
  const [statusDate, setStatusDate] = useState<string>(todayISO());
  const [statusDateSaving, setStatusDateSaving] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const tableView = useEmployeeTableView(data);
  const {
    sortField, setSortField, sortDir, setSortDir,
    visibleCols, setVisibleCols, colFilters, setColFilters,
    page, setPage, pageSize, setPageSize,
    uniqueVals, filtered, paginated, totalPages, activeCols, hasActiveFilters,
  } = tableView;

  useRealtimePostgresChanges('employees-page-realtime', REALTIME_TABLES_EMPLOYEES, () => {
    runSafe(refetchEmployees(), '[EmployeesPage] refetch on mount failed');
  });

  const syncSystemAfterEmployeeImport = useCallback(async () => {
    const shouldRefresh = (value: string) =>
      value.includes('employee') || value.includes('dashboard') || value.includes('order')
      || value.includes('attendance') || value.includes('advance') || value.includes('salary')
      || value.includes('fuel') || value.includes('vehicle') || value.includes('platform')
      || value.includes('alert') || value.includes('tier') || value.includes('app');
    const predicate = (query: { queryKey: readonly unknown[] }) => {
      const keyText = query.queryKey.map((part) => String(part).toLowerCase()).join(' ');
      return shouldRefresh(keyText);
    };
    await queryClient.invalidateQueries({ predicate });
    await queryClient.refetchQueries({ predicate, type: 'active' });
  }, [queryClient]);

  // Always use allEmployeesData to display all employees including absconded and terminated
  useEffect(() => {
    setData(allEmployeesData ?? []);
  }, [allEmployeesData]);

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



  useEffect(() => {
    return () => {
      if (uploadIntervalRef.current) {
        clearInterval(uploadIntervalRef.current);
        uploadIntervalRef.current = null;
      }
    };
  }, []);

  const {
    handleSort, saveField, handleSaveStatusWithDate, handleDelete,
    setColFilter, runExportDetailed, runTemplateDownload, runPrintDetailed,
    runImportFile,
  } = useEmployeeActions({
    data, setData, filtered, sortField, setSortField, sortDir, setSortDir,
    toast, permissions, deleteEmployee, setDeleteEmployee, setDeleting,
    setActionLoading, setIsUploading, setUploadProgress, setUploadReport,
    setUploadLiveStats, uploadIntervalRef, refetchEmployees,
    syncSystemAfterEmployeeImport,
    statusDateDialog, statusDate, setStatusDateSaving, setStatusDateDialog,
    tableRef, colFilters, setColFilters,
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

  // ── Clear selectedEmployee if no longer visible in current month ──
  // (moved out of render body into an effect to avoid setState during render)
  const selectedEmp = selectedEmployee
    ? ((employeesData).find(e => e.id === selectedEmployee) ?? data.find(e => e.id === selectedEmployee))
    : undefined;
  const selectedEmpVisible = selectedEmp
    ? isEmployeeVisibleInMonth(selectedEmp, activeEmployeeIdsInMonth)
    : false;

  const requestedEmployeeId = searchParams.get('employee');

  useEffect(() => {
    if (!requestedEmployeeId || selectedEmployee === requestedEmployeeId) return;
    if (data.some((employee) => employee.id === requestedEmployeeId)) {
      setSelectedEmployee(requestedEmployeeId);
    }
  }, [data, requestedEmployeeId, selectedEmployee]);

  const closeEmployeeProfile = useCallback(() => {
    setSelectedEmployee(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('employee');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (selectedEmployee && selectedEmp && !selectedEmpVisible) {
      setSelectedEmployee(null);
    }
  }, [selectedEmployee, selectedEmp, selectedEmpVisible]);

  // ── profile view ──
  if (selectedEmployee && selectedEmp && selectedEmpVisible) {
    return (
      <Suspense fallback={<InlineLoader minHeightClassName="min-h-[420px]" />}>
        <EmployeeProfile
          employee={selectedEmp}
          onBack={closeEmployeeProfile}
          onEdit={permissions.can_edit ? (emp) => {
            setEditEmployee(emp);
            setShowAddModal(true);
          } : undefined}
        />
        {showAddModal && (
          <Suspense fallback={<InlineLoader />} >
            <EmployeeFormModal
              open={showAddModal}
              editEmployee={editEmployee}
              onClose={() => { setShowAddModal(false); setEditEmployee(null); }}
              onSuccess={() => { runSafe(refetchEmployees(), '[EmployeesPage] refetch after save failed'); setShowAddModal(false); setEditEmployee(null); }}
            />
          </Suspense>
        )}
      </Suspense>
    );
  }

  if (employeesError && !loading) {
    return (
      <div className="space-y-4" dir={isRTL ? 'rtl' : 'ltr'}>
      <div>
        <nav className="page-breadcrumb"><span>{t('home')}</span><span className="page-breadcrumb-sep">/</span><span>{t('employees')}</span></nav>
      </div>
        <QueryErrorRetry
          error={employeesError}
          onRetry={() => { refetchEmployees(); }}
          title={t('employeesLoadError')}
          hint={t('employeesLoadHint')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Real-time presence — who else is on this page */}
      {presence.onlineUsers.length > 0 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-[10px] text-muted-foreground">{t('connectedNow')}</span>
          <PresenceAvatars users={presence.onlineUsers} isAdmin={role === 'admin'} />
        </div>
      )}

      {/* ── Tab switcher ── */}
      <Tabs
        value={activeView}
        onValueChange={(view) => setActiveView(view as EmployeeView)}
        className="space-y-3"
      >
        <TabsList aria-label={t('employees')} className="w-fit">
          <TabsTrigger value="table" className="gap-2 px-3">
            <Table2 size={15} aria-hidden />
            {t('employeeTable')}
          </TabsTrigger>
          <TabsTrigger value="kpi" className="gap-2 px-3">
            <BarChart2 size={15} aria-hidden />
            {t('performanceIndicators')}
          </TabsTrigger>
        </TabsList>

      {/* ── KPI tab ── */}
      <TabsContent value="kpi" className="mt-0">
        <EmployeeKPIs allEmployees={allEmployeesData} onSelectEmployee={setSelectedEmployee} />
      </TabsContent>

      {/* ── Table tab ── */}
      <TabsContent value="table" className="mt-0 space-y-4">
      <EmployeeActionsBar
        actionLoading={actionLoading}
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
        filteredCount={filtered.length}
        totalCount={data.length}
      />

      <EmployeeDetailedTable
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
        refetchEmployees={refetchEmployees}
        presenceActiveRows={presence.activeRows}
        onRowEditStart={handleRowEditStart}
        onRowEditEnd={handleRowEditEnd}
      />

      {/* Modals */}
      {showAddModal && (
        <Suspense fallback={<InlineLoader />} >
          <EmployeeFormModal
            open={showAddModal}
            editEmployee={editEmployee}
            onClose={() => { setShowAddModal(false); setEditEmployee(null); }}
            onSuccess={() => { runSafe(refetchEmployees(), '[EmployeesPage] refetch after save failed'); setShowAddModal(false); setEditEmployee(null); }}
          />
        </Suspense>
      )}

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

    </div>
  );
};

export default Employees;
