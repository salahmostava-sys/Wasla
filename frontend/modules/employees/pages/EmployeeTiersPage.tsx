import { usePermissions } from '@shared/hooks/usePermissions';
import { useLanguage } from '@app/providers/LanguageContext';
import { useEmployeeTierPageData } from '@modules/employees/hooks/useEmployeeTierPageData';
import { useTierTableView } from '@modules/employees/hooks/useTierTableView';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import { useTierFileActions } from '@modules/employees/hooks/useTierFileActions';
import { useAbscondedTierMonitor } from '@modules/employees/hooks/useAbscondedTierMonitor';
import { TierEditableTable } from '@modules/employees/components/tiers/TierEditableTable';
import {
  AbscondedTierBanner,
  AbscondedTierReviewDialog,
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
  } = rowEditor;

  const {
    alerts: abscondedAlerts,
    visible: abscondedVisible,
    reviewOpen: abscondedReviewOpen,
    updating: updatingAbsconded,
    openReview: openAbscondedReview,
    closeReview: closeAbscondedReview,
    dismiss: dismissAbscondedBanner,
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
    // Not `flex-1 min-h-0`: that pattern bounds this page to the leftover viewport
    // height and gives the table its own internal scrollbar, which — with the stats
    // row and the absconded banner both present — left too little room for the table
    // to be usable and the outer page unable to scroll past it. Every other list page
    // in the app instead grows with its content and lets `#main-content` scroll.
    <div className="flex flex-col w-full gap-5" dir={isRTL ? 'rtl' : 'ltr'}>
      <TierPageHeader
        addingRow={addingRow}
        canEdit={perms.can_edit}
        onAdd={() => setAddingRow(true)}
        fileActionsLoading={fileActionsLoading}
        loading={loading}
        onDownloadTemplate={downloadTierTemplate}
        onImportFile={importTiersExcel}
        onExport={exportTiersExcel}
        onPrint={printTiersTable}
      />
      {abscondedVisible ? (
        <AbscondedTierBanner
          count={abscondedAlerts.length}
          onReview={openAbscondedReview}
          onDismiss={dismissAbscondedBanner}
        />
      ) : null}
      <TierStats tiers={tiers} />
      <TierToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        loading={loading}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        visibleCount={filtered.length}
        totalCount={tiers.length}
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
        canDelete={perms.can_delete}
        editor={rowEditor}
      />

      <AbscondedTierReviewDialog
        open={abscondedReviewOpen}
        alerts={abscondedAlerts}
        canEdit={perms.can_edit}
        updating={updatingAbsconded}
        onCancel={closeAbscondedReview}
        onConfirm={confirmAbscondedUpdate}
      />
    </div>
  );
};

export default EmployeeTiers;
