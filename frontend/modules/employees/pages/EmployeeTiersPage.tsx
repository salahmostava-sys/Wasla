import { useMemo } from 'react';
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
  TierStats,
} from '@modules/employees/components/tiers/TierPageSections';
import {
  findAbscondedDeliveredTierIds,
  findNextRenewalSummary,
} from '@modules/employees/lib/tierInventory';
import { todayISO } from '@shared/lib/formatters';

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
  } = useTierTableView(tiers, monitoredEmployees);

  const rowEditor = useTierRowEditor({
    canEdit: perms.can_edit,
    canDelete: perms.can_delete,
    refetch: refetchTiersData,
  });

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

  const abscondedSimCount = useMemo(
    () => findAbscondedDeliveredTierIds(tiers, monitoredEmployees).size,
    [tiers, monitoredEmployees],
  );
  const nextRenewal = useMemo(
    () => findNextRenewalSummary(tiers, todayISO()),
    [tiers],
  );

  return (
    <div className="ds-page-stack w-full" dir={isRTL ? 'rtl' : 'ltr'}>
      <TierStats
        tiers={tiers}
        employees={monitoredEmployees}
        visibleCount={filtered.length}
        hasActiveFilters={hasActiveFilters}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
      />

      {abscondedVisible ? (
        <AbscondedTierBanner
          count={abscondedSimCount || abscondedAlerts.reduce((sum, alert) => sum + alert.tierIds.length, 0)}
          nextRenewalDate={nextRenewal?.date}
          onReview={openAbscondedReview}
          onDismiss={dismissAbscondedBanner}
        />
      ) : null}

      <TierEditableTable
        loading={loading}
        rows={filtered}
        employees={employees}
        allEmployees={monitoredEmployees}
        apps={apps}
        sortField={sortField}
        sortDir={sortDir}
        onSort={handleSort}
        search={search}
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        canEdit={perms.can_edit}
        canDelete={perms.can_delete}
        editor={rowEditor}
        fileActionsLoading={fileActionsLoading}
        onDownloadTemplate={downloadTierTemplate}
        onImportFile={importTiersExcel}
        onExport={exportTiersExcel}
        onPrint={printTiersTable}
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
