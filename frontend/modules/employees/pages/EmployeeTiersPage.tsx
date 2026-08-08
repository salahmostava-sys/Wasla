import { useState, useEffect, useRef } from 'react';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { employeeTierService } from '@services/employeeTierService';
import { logError } from '@shared/lib/logger';

import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
} from '@modules/employees/types/tier.types';
import { useEmployeeTierPageData } from '@modules/employees/hooks/useEmployeeTierPageData';
import { useTierTableView } from '@modules/employees/hooks/useTierTableView';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import { useTierFileActions } from '@modules/employees/hooks/useTierFileActions';
import { TierEditableTable } from '@modules/employees/components/tiers/TierEditableTable';
import {
  AbscondedTierAlertDialog,
  TierPageHeader,
  TierStats,
  TierToolbar,
  type AbscondedTierAlert,
} from '@modules/employees/components/tiers/TierPageSections';

const EmployeeTiers = () => {
  const { toast } = useToast();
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

  const [abscondedAlert, setAbscondedAlert] = useState<AbscondedTierAlert | null>(null);
  const processedAbscondedRef = useRef<Set<string>>(new Set());
  const [updatingAbsconded, setUpdatingAbsconded] = useState(false);

  useEffect(() => {
    const checkAbsconded = async () => {
      const abscondedEmpIds = monitoredEmployees
        .filter(e => e.sponsorship_status === 'absconded')
        .map(e => e.id);

      if (abscondedEmpIds.length === 0) return;

      const newlyAbsconded = abscondedEmpIds.filter(id => !processedAbscondedRef.current.has(id));
      const affectedTiers = tiers.filter(
        t => abscondedEmpIds.includes(t.employee_id) && t.delivery_status === STATUS_DELIVERED
      );

      if (affectedTiers.length === 0) return;

      const firstAffected = affectedTiers[0];
      if (firstAffected && newlyAbsconded.includes(firstAffected.employee_id)) {
        const emp = monitoredEmployees.find(e => e.id === firstAffected.employee_id);
        const assignments = await employeeTierService.getActiveAssignmentWithVehicleByEmployee(firstAffected.employee_id);

        const firstAssignment = assignments?.[0] as { vehicles?: { plate_number?: string | null } } | undefined;
        const plate = firstAssignment?.vehicles?.plate_number || 'غير مسجلة';

        const employeeAffectedTierIds = affectedTiers
          .filter(t => t.employee_id === firstAffected.employee_id)
          .map(t => t.id);

        setAbscondedAlert({
          name: emp?.name || '—',
          simNumber: firstAffected.sim_number || '—',
          vehiclePlate: plate,
          tierIds: employeeAffectedTierIds,
          employeeId: firstAffected.employee_id,
        });
        processedAbscondedRef.current.add(firstAffected.employee_id);
      }
    };

    if (monitoredEmployees.length > 0 && tiers.length > 0) checkAbsconded();
  }, [monitoredEmployees, tiers]);

  const handleConfirmAbsconded = async () => {
    if (!abscondedAlert) return;
    if (!perms.can_edit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية التعديل', variant: 'destructive' });
      setAbscondedAlert(null);
      return;
    }

    setUpdatingAbsconded(true);
    try {
      for (const tierId of abscondedAlert.tierIds) {
        await employeeTierService.updateTier(tierId, { delivery_status: STATUS_NOT_DELIVERED });
      }
      toast({ title: 'تم التحديث', description: `تم تغيير حالة ${abscondedAlert.tierIds.length} شريحة إلى "غير مسلّمة"` });
      refetchTiersData().catch(() => {});
    } catch (e) {
      logError('[EmployeeTiers] failed to update absconded tiers', e);
      toast({ title: 'خطأ', description: 'فشل تحديث حالة الشرائح', variant: 'destructive' });
    } finally {
      setUpdatingAbsconded(false);
      setAbscondedAlert(null);
    }
  };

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
    <div className="flex flex-col flex-1 min-h-0 w-full gap-5" dir="rtl">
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
        onCancel={() => setAbscondedAlert(null)}
        onConfirm={handleConfirmAbsconded}
      />
    </div>
  );
};

export default EmployeeTiers;
