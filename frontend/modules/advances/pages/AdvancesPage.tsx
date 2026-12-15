import { runSafe } from '@shared/lib/logger';
import { formatCurrency } from '@shared/lib/formatters';

import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, UserPlus, AlertTriangle } from 'lucide-react';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { Button } from '@shared/components/ui/button';
import { advanceService } from '@services/advanceService';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useAdvancedFilter } from '@shared/hooks/useAdvancedFilter';
import { ADVANCES_FILTERS } from '@shared/config/filterConfigs';
import type { Advance } from '@modules/advances/types/advance.types';
import { useAdvanceTable } from '@modules/advances/hooks/useAdvanceTable';
import { AdvanceFilters } from '@modules/advances/components/AdvanceFilters';
import { AdvanceTable } from '@modules/advances/components/AdvanceTable';
import { useUrlParamState } from '@shared/hooks/useUrlParamState';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { ResidencyFinesPanel } from '@modules/advances/components/ResidencyFinesPanel';
import { payrollChangedForAllMonths } from '@modules/salaries/lib/payrollFreshness';
const loadTransactionsModal = () => import('@modules/advances/components/AdvanceTransactionsModal');
const loadManagementDialogs = () => import('@modules/advances/components/AdvanceManagementDialogs');
const loadWriteOffDialogs = () => import('@modules/advances/components/AdvanceWriteOffDialogs');
const loadEditAdvanceDialog = () => import('@modules/advances/components/AdvanceEditDialog');

const EditAdvanceModal = lazy(() =>
  loadEditAdvanceDialog().then((module) => ({ default: module.EditAdvanceModal })),
);
const TransactionsModal = lazy(() =>
  loadTransactionsModal().then((module) => ({ default: module.TransactionsModal })),
);
const WriteOffDialog = lazy(() =>
  loadWriteOffDialogs().then((module) => ({ default: module.WriteOffDialog })),
);
const RestoreWriteOffDialog = lazy(() =>
  loadWriteOffDialogs().then((module) => ({ default: module.RestoreWriteOffDialog })),
);
const AddEmployeeAdvanceDialog = lazy(() =>
  loadManagementDialogs().then((module) => ({ default: module.AddEmployeeAdvanceDialog })),
);
const DeleteAllEmployeeAdvancesDialog = lazy(() =>
  loadManagementDialogs().then((module) => ({ default: module.DeleteAllEmployeeAdvancesDialog })),
);

const prefetchAdvanceDialogs = () => {
  runSafe(loadTransactionsModal(), 'AdvancesPage.loadTransactionsModal');
  runSafe(loadManagementDialogs(), 'AdvancesPage.loadManagementDialogs');
  runSafe(loadWriteOffDialogs(), 'AdvancesPage.loadWriteOffDialogs');
  runSafe(loadEditAdvanceDialog(), 'AdvancesPage.loadEditAdvanceDialog');
};
type TransactionsEmployee = {
  id: string;
  name: string;
  nationalId: string;
  totalDebt: number;
  totalPaid: number;
  remaining: number;
  isWrittenOff?: boolean;
  allAdvances: Advance[];
};
type WriteOffEmployee = { name: string; remaining: number; advanceIds: string[] };
type RestoreWriteOffEmployee = { name: string; advanceIds: string[] };

const Advances = () => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { permissions } = usePermissions('advances');
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [employees, setEmployees] = useState<
    { id: string; name: string; national_id?: string | null; sponsorship_status?: string | null }[]
  >([]);
  const {
    data: advancesPageData,
    isLoading: loading,
    error: advancesPageError,
    refetch: refetchAdvancesData,
  } = useQuery({
    queryKey: ['advances', uid, 'page-data'],
    enabled,
    queryFn: async () => {
      const [advRows, empRows] = await Promise.all([
        advanceService.getAll(),
        advanceService.getEmployees(),
      ]);
      return {
        advances: advRows || [],
        employees: empRows || [],
      };
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });
  // Every advance write (add, edit, delete, import, write-off, restore) ends here, and each one
  // changes what the payroll deducts, for any month, so payroll refreshes with the advances list.
  const refetchAdvancesAndPayroll = useCallback(
    () => Promise.all([refetchAdvancesData(), payrollChangedForAllMonths(queryClient, uid)]),
    [refetchAdvancesData, queryClient, uid],
  );
  const [search, setSearch] = useUrlParamState('search');
  // The input and URL follow `search` immediately; the table filter trails at low priority.
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useUrlParamState('status', 'all');
  const [section, setSection] = useUrlParamState('section', 'advances');
  const { filters, setFilter, resetFilters, activeCount } = useAdvancedFilter(ADVANCES_FILTERS);
  const [showWrittenOff, setShowWrittenOff] = useState(false);
  const [editAdvance, setEditAdvance] = useState<Advance | null>(null);
  const [transactionsEmployee, setTransactionsEmployee] = useState<TransactionsEmployee | null>(
    null,
  );
  const [writeOffEmployee, setWriteOffEmployee] = useState<WriteOffEmployee | null>(null);
  const [restoreWriteOffEmployee, setRestoreWriteOffEmployee] =
    useState<RestoreWriteOffEmployee | null>(null);
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [deleteEmployeeAdvancesId, setDeleteEmployeeAdvancesId] = useState<string | null>(null);
  const [deletingEmployeeAdvances, setDeletingEmployeeAdvances] = useState(false);

  const {
    tableRef,
    sortField,
    sortDir,
    handleSort,
    abscondedWithDebt,
    employeeSummaries,
    filtered,
    grandTotals,
    writtenOffTotals,
    fetchAll,
    handleImportAdvances,
    isImporting,
    handleExport,
    handleTemplate,
    handlePrintTable,
    handleDeleteEmployeeAllAdvances,
  } = useAdvanceTable({
    advances,
    employees,
    search: deferredSearch,
    statusFilter,
    showWrittenOff,
    filters,
    refetchAdvancesData: refetchAdvancesAndPayroll,
    deleteEmployeeAdvancesId,
    setDeleteEmployeeAdvancesId,
    setDeletingEmployeeAdvances,
  });

  // Local state mirrors React Query data — kept intentionally because useAdvanceTable
  // receives these arrays and may trigger optimistic updates via fetchAll/refetchAdvancesData.
  // Removing local state would require refactoring useAdvanceTable to work directly with query data.
  useEffect(() => {
    if (!advancesPageData) return;
    setAdvances(advancesPageData.advances);
    setEmployees(advancesPageData.employees);
  }, [advancesPageData]);

  // Track whether we already showed an error toast for this error instance
  // to avoid re-firing on every re-render (e.g. tab switch back)
  const lastErrorToastedRef = useRef<unknown>(null);
  useEffect(() => {
    if (!advancesPageError) {
      lastErrorToastedRef.current = null;
      return;
    }
    if (lastErrorToastedRef.current === advancesPageError) return;
    lastErrorToastedRef.current = advancesPageError;
    const message =
      advancesPageError instanceof Error ? advancesPageError.message : t('advanceLoadFailed');
    toast({ title: t('advanceLoadError'), description: message, variant: 'destructive' });
  }, [advancesPageError, toast, t]);

  if (advancesPageError && !loading) {
    return (
      <div className="advances-page ds-page-stack" dir={i18n.dir()}>
        <QueryErrorRetry
          error={advancesPageError}
          onRetry={() => refetchAdvancesData()}
          title={t('advanceLoadFailed')}
          hint={t('advanceLoadHint')}
        />
      </div>
    );
  }

  return (
    <div className="advances-page ds-page-stack" dir={i18n.dir()}>
      <PageHeader
        breadcrumbs={[t('home'), t('advancesAndResidencyFines')]}
        breadcrumbLabel={t('advanceBreadcrumb')}
        title={
          <>
            <CreditCard size={20} aria-hidden /> {t('advancesAndResidencyFines')}
          </>
        }
        actions={section !== 'advances' ? undefined : (
          <AdvancePageActions
            canEdit={permissions.can_edit}
            showWrittenOff={showWrittenOff}
            setShowAddEmployee={setShowAddEmployee}
            isImporting={isImporting}
            handleExport={handleExport}
            handleTemplate={handleTemplate}
            handleImportAdvances={handleImportAdvances}
            handlePrintTable={handlePrintTable}
          />
        )}
      />

      <Tabs value={section} onValueChange={setSection} dir={i18n.dir()}>
      <TabsList aria-label={t('advancesSectionLabel')}>
        <TabsTrigger value="advances">{t('advances')}</TabsTrigger>
        <TabsTrigger value="residency">{t('residencyFines')}</TabsTrigger>
      </TabsList>

      <TabsContent value="advances" className="mt-4 space-y-4">

      {/* Four figures read side by side: two per row on a phone, one row from md.
          Amounts stay in the body ink — colour is kept for status, and "remaining"
          is a balance, not an error. */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: t('advanceRiderCount'), value: grandTotals.count },
          { label: t('advanceTotalDebt'), value: formatCurrency(grandTotals.totalDebt, t('currencySar')) },
          { label: t('advanceTotalPaid'), value: formatCurrency(grandTotals.totalPaid, t('currencySar')) },
          { label: t('advanceTotalRemaining'), value: formatCurrency(grandTotals.remaining, t('currencySar')) },
        ].map((s) => (
          <div key={s.label} className="min-w-0 rounded-xl border bg-card px-4 py-3">
            <p className="truncate text-sm text-muted-foreground">{s.label}</p>
            <p className="kpi-value mt-1 truncate text-xl text-foreground sm:text-2xl">{s.value}</p>
          </div>
        ))}
      </div>

      <AdvanceFilters
        writtenOffTotals={writtenOffTotals}
        showWrittenOff={showWrittenOff}
        setShowWrittenOff={setShowWrittenOff}
        search={search}
        setSearch={setSearch}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
      />

      <AdvanceAbscondedDebtWarning
        showWrittenOff={showWrittenOff}
        abscondedWithDebt={abscondedWithDebt}
        canEdit={permissions.can_edit}
        setWriteOffEmployee={setWriteOffEmployee}
      />

      <AdvanceTable
        loading={loading}
        filtered={filtered}
        grandTotals={grandTotals}
        permissions={permissions}
        sortField={sortField}
        sortDir={sortDir}
        handleSort={handleSort}
        tableRef={tableRef}
        filters={filters}
        setFilter={setFilter}
        resetFilters={resetFilters}
        activeCount={activeCount}
        setTransactionsEmployee={(value) => {
          prefetchAdvanceDialogs();
          setTransactionsEmployee(value);
        }}
        setDeleteEmployeeAdvancesId={(value) => {
          if (value) prefetchAdvanceDialogs();
          setDeleteEmployeeAdvancesId(value);
        }}
      />
      </TabsContent>

      <TabsContent value="residency" className="mt-4">
        <ResidencyFinesPanel
          uid={uid}
          enabled={enabled}
          employees={employees}
          canEdit={permissions.can_edit}
          canDelete={permissions.can_delete}
        />
      </TabsContent>
      </Tabs>

      <AdvancePageDialogs
        editAdvance={editAdvance}
        setEditAdvance={setEditAdvance}
        transactionsEmployee={transactionsEmployee}
        setTransactionsEmployee={setTransactionsEmployee}
        writeOffEmployee={writeOffEmployee}
        setWriteOffEmployee={setWriteOffEmployee}
        restoreWriteOffEmployee={restoreWriteOffEmployee}
        setRestoreWriteOffEmployee={setRestoreWriteOffEmployee}
        showAddEmployee={showAddEmployee}
        setShowAddEmployee={setShowAddEmployee}
        deleteEmployeeAdvancesId={deleteEmployeeAdvancesId}
        setDeleteEmployeeAdvancesId={setDeleteEmployeeAdvancesId}
        deletingEmployeeAdvances={deletingEmployeeAdvances}
        handleDeleteEmployeeAllAdvances={handleDeleteEmployeeAllAdvances}
        fetchAll={fetchAll}
        advances={advances}
        filtered={filtered}
        employees={employees}
        employeeSummaries={employeeSummaries}
        canEdit={permissions.can_edit}
      />
    </div>
  );
};

export default Advances;

type AdvanceDialogsProps = Readonly<{
  editAdvance: Advance | null;
  setEditAdvance: (value: Advance | null) => void;
  transactionsEmployee: TransactionsEmployee | null;
  setTransactionsEmployee: (value: TransactionsEmployee | null) => void;
  writeOffEmployee: WriteOffEmployee | null;
  setWriteOffEmployee: (value: WriteOffEmployee | null) => void;
  restoreWriteOffEmployee: RestoreWriteOffEmployee | null;
  setRestoreWriteOffEmployee: (value: RestoreWriteOffEmployee | null) => void;
  showAddEmployee: boolean;
  setShowAddEmployee: (value: boolean) => void;
  deleteEmployeeAdvancesId: string | null;
  setDeleteEmployeeAdvancesId: (value: string | null) => void;
  deletingEmployeeAdvances: boolean;
  handleDeleteEmployeeAllAdvances: ReturnType<
    typeof useAdvanceTable
  >['handleDeleteEmployeeAllAdvances'];
  fetchAll: ReturnType<typeof useAdvanceTable>['fetchAll'];
  advances: Advance[];
  filtered: ReturnType<typeof useAdvanceTable>['filtered'];
  employees: {
    id: string;
    name: string;
    national_id?: string | null;
    sponsorship_status?: string | null;
  }[];
  employeeSummaries: ReturnType<typeof useAdvanceTable>['employeeSummaries'];
  canEdit: boolean;
}>;

function AdvancePageDialogs({
  editAdvance,
  setEditAdvance,
  transactionsEmployee,
  setTransactionsEmployee,
  writeOffEmployee,
  setWriteOffEmployee,
  restoreWriteOffEmployee,
  setRestoreWriteOffEmployee,
  showAddEmployee,
  setShowAddEmployee,
  deleteEmployeeAdvancesId,
  setDeleteEmployeeAdvancesId,
  deletingEmployeeAdvances,
  handleDeleteEmployeeAllAdvances,
  fetchAll,
  advances,
  filtered,
  employees,
  employeeSummaries,
  canEdit,
}: AdvanceDialogsProps) {
  return (
    <Suspense fallback={null}>
      {editAdvance && (
        <EditAdvanceModal
          advance={editAdvance}
          onClose={() => setEditAdvance(null)}
          onSaved={fetchAll}
        />
      )}

      <AdvanceEmployeeTransactions
        transactionsEmployee={transactionsEmployee}
        advances={advances}
        canEdit={canEdit}
        fetchAll={fetchAll}
        setTransactionsEmployee={setTransactionsEmployee}
        setEditAdvance={setEditAdvance}
        filtered={filtered}
        setWriteOffEmployee={setWriteOffEmployee}
        setRestoreWriteOffEmployee={setRestoreWriteOffEmployee}
      />

      <AdvanceDebtDialogs
        writeOffEmployee={writeOffEmployee}
        restoreWriteOffEmployee={restoreWriteOffEmployee}
        setWriteOffEmployee={setWriteOffEmployee}
        setRestoreWriteOffEmployee={setRestoreWriteOffEmployee}
        fetchAll={fetchAll}
      />

      <AdvanceEmployeeManagement
        showAddEmployee={showAddEmployee}
        setShowAddEmployee={setShowAddEmployee}
        employees={employees}
        employeeSummaries={employeeSummaries}
        setTransactionsEmployee={setTransactionsEmployee}
        deleteEmployeeAdvancesId={deleteEmployeeAdvancesId}
        setDeleteEmployeeAdvancesId={setDeleteEmployeeAdvancesId}
        deletingEmployeeAdvances={deletingEmployeeAdvances}
        handleDeleteEmployeeAllAdvances={handleDeleteEmployeeAllAdvances}
      />
    </Suspense>
  );
}
function AdvanceEmployeeTransactions({
  transactionsEmployee,
  advances,
  canEdit,
  fetchAll,
  setTransactionsEmployee,
  setEditAdvance,
  filtered,
  setWriteOffEmployee,
  setRestoreWriteOffEmployee,
}: Pick<
  AdvanceDialogsProps,
  | 'transactionsEmployee'
  | 'advances'
  | 'canEdit'
  | 'fetchAll'
  | 'setTransactionsEmployee'
  | 'setEditAdvance'
  | 'filtered'
  | 'setWriteOffEmployee'
  | 'setRestoreWriteOffEmployee'
>) {
  return (
    transactionsEmployee && (
      <TransactionsModal
        employeeId={transactionsEmployee.id}
        employeeName={transactionsEmployee.name}
        nationalId={transactionsEmployee.nationalId}
        totalDebt={transactionsEmployee.totalDebt}
        totalPaid={transactionsEmployee.totalPaid}
        remaining={transactionsEmployee.remaining}
        advances={advances}
        allAdvances={advances}
        isWrittenOff={transactionsEmployee.isWrittenOff}
        canEdit={canEdit}
        onClose={() => setTransactionsEmployee(null)}
        onRefresh={fetchAll}
        onEditAdvance={(adv) => {
          setTransactionsEmployee(null);
          setEditAdvance(adv);
        }}
        onWriteOff={() => {
          const summary = filtered.find(
            (employee) => employee.employeeId === transactionsEmployee.id,
          );
          if (summary)
            setWriteOffEmployee({
              name: summary.employeeName,
              remaining: summary.remaining,
              advanceIds: summary.allAdvances.map((a) => a.id),
            });
          setTransactionsEmployee(null);
        }}
        onRestore={() => {
          const summary = filtered.find(
            (employee) => employee.employeeId === transactionsEmployee.id,
          );
          if (summary)
            setRestoreWriteOffEmployee({
              name: summary.employeeName,
              advanceIds: summary.allAdvances.map((a) => a.id),
            });
          setTransactionsEmployee(null);
        }}
      />
    )
  );
}

function AdvanceDebtDialogs({
  writeOffEmployee,
  restoreWriteOffEmployee,
  setWriteOffEmployee,
  setRestoreWriteOffEmployee,
  fetchAll,
}: Pick<
  AdvanceDialogsProps,
  | 'writeOffEmployee'
  | 'restoreWriteOffEmployee'
  | 'setWriteOffEmployee'
  | 'setRestoreWriteOffEmployee'
  | 'fetchAll'
>) {
  return (
    <>
      {writeOffEmployee && (
        <WriteOffDialog
          employeeName={writeOffEmployee.name}
          remaining={writeOffEmployee.remaining}
          advanceIds={writeOffEmployee.advanceIds}
          onClose={() => setWriteOffEmployee(null)}
          onDone={fetchAll}
        />
      )}
      {restoreWriteOffEmployee && (
        <RestoreWriteOffDialog
          employeeName={restoreWriteOffEmployee.name}
          advanceIds={restoreWriteOffEmployee.advanceIds}
          onClose={() => setRestoreWriteOffEmployee(null)}
          onDone={fetchAll}
        />
      )}
    </>
  );
}

function AdvanceEmployeeManagement({
  showAddEmployee,
  setShowAddEmployee,
  employees,
  employeeSummaries,
  setTransactionsEmployee,
  deleteEmployeeAdvancesId,
  setDeleteEmployeeAdvancesId,
  deletingEmployeeAdvances,
  handleDeleteEmployeeAllAdvances,
}: Pick<
  AdvanceDialogsProps,
  | 'showAddEmployee'
  | 'setShowAddEmployee'
  | 'employees'
  | 'employeeSummaries'
  | 'setTransactionsEmployee'
  | 'deleteEmployeeAdvancesId'
  | 'setDeleteEmployeeAdvancesId'
  | 'deletingEmployeeAdvances'
  | 'handleDeleteEmployeeAllAdvances'
>) {
  return (
    <>
      {showAddEmployee && (
        <AddEmployeeAdvanceDialog
          open={showAddEmployee}
          onOpenChange={(v) => {
            if (!v) setShowAddEmployee(false);
          }}
          employees={employees}
          employeeSummaries={employeeSummaries}
          onPickEmployee={(e) => {
            setTransactionsEmployee({
              id: e.id,
              name: e.name,
              nationalId: '',
              totalDebt: 0,
              totalPaid: 0,
              remaining: 0,
              isWrittenOff: false,
              allAdvances: [],
            });
          }}
        />
      )}
      {Boolean(deleteEmployeeAdvancesId) && (
        <DeleteAllEmployeeAdvancesDialog
          open={Boolean(deleteEmployeeAdvancesId)}
          onOpenChange={(v) => {
            if (!v) setDeleteEmployeeAdvancesId(null);
          }}
          deleting={deletingEmployeeAdvances}
          onConfirm={handleDeleteEmployeeAllAdvances}
        />
      )}
    </>
  );
}

function AdvancePageActions({
  canEdit,
  showWrittenOff,
  setShowAddEmployee,
  isImporting,
  handleExport,
  handleTemplate,
  handleImportAdvances,
  handlePrintTable,
}: Readonly<
  Pick<
    ReturnType<typeof useAdvanceTable>,
    'isImporting' | 'handleExport' | 'handleTemplate' | 'handleImportAdvances' | 'handlePrintTable'
  > & { canEdit: boolean; showWrittenOff: boolean; setShowAddEmployee: (value: boolean) => void }
>) {
  const { t } = useTranslation();
  return (
    <>
      <FileActionsMenu
        loading={isImporting}
        onExport={handleExport}
        onDownloadTemplate={handleTemplate}
        onImportFile={canEdit ? handleImportAdvances : undefined}
        onPrint={handlePrintTable}
      />
      {canEdit && !showWrittenOff && (
        <Button
          size="sm"
          className="gap-2 h-8"
          onClick={() => {
            prefetchAdvanceDialogs();
            setShowAddEmployee(true);
          }}
          onFocus={prefetchAdvanceDialogs}
          onMouseEnter={prefetchAdvanceDialogs}
        >
          <UserPlus size={14} /> {t('advanceNewRider')}
        </Button>
      )}
    </>
  );
}

function AdvanceAbscondedDebtWarning({
  showWrittenOff,
  abscondedWithDebt,
  canEdit,
  setWriteOffEmployee,
}: Readonly<
  Pick<ReturnType<typeof useAdvanceTable>, 'abscondedWithDebt'> & {
    showWrittenOff: boolean;
    canEdit: boolean;
    setWriteOffEmployee: (value: WriteOffEmployee | null) => void;
  }
>) {
  const { t } = useTranslation();
  return (
    !showWrittenOff &&
    abscondedWithDebt.length > 0 && (
      <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle size={16} className="text-destructive flex-shrink-0" />
          <span className="text-sm font-semibold text-destructive">
            {t('advanceAbscondedDebtWarning', { count: abscondedWithDebt.length })}
          </span>
        </div>
        <div className="space-y-2">
          {abscondedWithDebt.map((emp) => (
            <div
              key={emp.id}
              className="flex items-center justify-between gap-3 bg-card px-3 py-2 border border-border/50 rounded-lg"
            >
              <div className="flex items-center gap-2">
                <span className="badge-urgent text-xs">{t('advanceAbsconded')}</span>
                <span className="text-sm font-medium text-foreground">{emp.name}</span>
                <span className="text-xs text-destructive font-bold">
                  {formatCurrency(emp.remaining, t('currencySar'))}
                </span>
              </div>
              {canEdit && (
                <Button
                  size="sm"
                  variant="destructive"
                  aria-label={t('advanceWriteOffNamed', { name: emp.name })}
                  className="h-7 text-xs gap-1"
                  onClick={() => {
                    prefetchAdvanceDialogs();
                    setWriteOffEmployee({
                      name: emp.name,
                      remaining: emp.remaining,
                      advanceIds: emp.activeIds,
                    });
                  }}
                >
                  <AlertTriangle size={12} /> {t('advanceWriteOff')}
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    )
  );
}
