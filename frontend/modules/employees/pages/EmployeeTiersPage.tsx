import { usePermissions } from '@shared/hooks/usePermissions';
import { useLanguage } from '@app/providers/LanguageContext';
import { useEmployeeTierPageData } from '@modules/employees/hooks/useEmployeeTierPageData';
import { useTierTableView } from '@modules/employees/hooks/useTierTableView';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import { useTierFileActions } from '@modules/employees/hooks/useTierFileActions';
import { useAbscondedTierMonitor } from '@modules/employees/hooks/useAbscondedTierMonitor';
import { TierEditableTable } from '@modules/employees/components/tiers/TierEditableTable';
import {
  AbscondedTierAlertDialog,
  TierPageHeader,
  TierStats,
  TierToolbar,
} from '@modules/employees/components/tiers/TierPageSections';

const EmployeeTiers = () => {
  const { isRTL } = useLanguage();
  const { permissions: perms } = usePermissions('employee_tiers');
  const {
    tiers,
    employees,
    monitoredEmployees,
    apps,
    loading,
    refetch: refetchTiersData,
  } = useEmployeeTierPageData();
  const {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    sortField,
    sortDir,
    handleSort,
    employeeMap: empMap,
    rows: filtered,
    hasActiveFilters,
    resetFilters,
  } = useTierTableView(tiers, employees);

  const rowEditor = useTierRowEditor({
    canEdit: perms.can_edit,
    canDelete: perms.can_delete,
    refetch: refetchTiersData,
  });
  const {
    addingRow,
    setAddingRow,
    selectedIds,
    bulkDeleting,
    bulkDelete,
  } = rowEditor;

  const {
    alert: abscondedAlert,
    updating: updatingAbsconded,
    dismiss: dismissAbscondedAlert,
    confirm: confirmAbscondedUpdate,
  } = useAbscondedTierMonitor({
    tiers,
    employees: monitoredEmployees,
    canEdit: perms.can_edit,
    refetch: refetchTiersData,
  });

  const {
    fileActionsLoading,
    downloadTierTemplate,
    exportTiersExcel,
    importTiersExcel,
    printTiersTable,
  } = useTierFileActions({
    tiers: filtered,
    apps,
    employees,
    employeeMap: empMap,
    canEdit: perms.can_edit,
    refetch: refetchTiersData,
  });

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full gap-5" dir={isRTL ? 'rtl' : 'ltr'}>
      <TierPageHeader
        addingRow={addingRow}
        canEdit={perms.can_edit}
        onAdd={() => setAddingRow(true)}
      />
      <TierStats tiers={tiers} />
      <TierToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        selectedCount={selectedIds.size}
        onBulkDelete={bulkDelete}
        bulkDeleting={bulkDeleting}
        canDelete={perms.can_delete}
        canEdit={perms.can_edit}
        fileActionsLoading={fileActionsLoading}
        loading={loading}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        visibleCount={filtered.length}
        totalCount={tiers.length}
        onDownloadTemplate={downloadTierTemplate}
        onImportFile={importTiersExcel}
        onExport={exportTiersExcel}
        onPrint={printTiersTable}
      />

      <TierEditableTable
        loading={loading}
        rows={filtered}
        employees={employees}
        apps={apps}
        sortField={sortField}
        sortDir={sortDir}
        onSort={handleSort}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        canEdit={perms.can_edit}
        editor={rowEditor}
      />

      <AbscondedTierAlertDialog
        alert={abscondedAlert}
        canEdit={perms.can_edit}
        updating={updatingAbsconded}
        onCancel={dismissAbscondedAlert}
        onConfirm={confirmAbscondedUpdate}
      />
    </div>
  );
};

export default EmployeeTiers;
