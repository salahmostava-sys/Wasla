import { formatStandardDateTime } from '@shared/lib/formatters';

import { useState, useEffect, useRef } from 'react';
import { getErrorMessage } from '@services/serviceError';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { employeeTierService } from '@services/employeeTierService';
import { printHtmlTable } from '@shared/lib/printTable';
import { logError } from '@shared/lib/logger';
import {
  EMPLOYEE_TIER_TEMPLATE_HEADERS,
} from '@shared/lib/employeeTierExcel';

import { loadXlsx } from '@shared/lib/xlsx';
import { toCellText } from '@shared/lib/text';

import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  statusLabel,
} from '@modules/employees/types/tier.types';
import {
  collectTierImportValidatedRows,
  mergeTierImportFailures,
} from '@modules/employees/lib/tierImport';
import { useEmployeeTierPageData } from '@modules/employees/hooks/useEmployeeTierPageData';
import { useTierTableView } from '@modules/employees/hooks/useTierTableView';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import { TierEditableTable } from '@modules/employees/components/tiers/TierEditableTable';
import {
  AbscondedTierAlertDialog,
  TierPageHeader,
  TierStats,
  TierToolbar,
  type AbscondedTierAlert,
} from '@modules/employees/components/tiers/TierPageSections';

/* ═══════════════════════════════════════════════════════════════
   MAIN COMPONENT
═══════════════════════════════════════════════════════════════ */


const EmployeeTiers = () => {
  const { toast } = useToast();
  const { permissions: perms } = usePermissions('employee_tiers');
  const [fileActionsLoading, setFileActionsLoading] = useState(false);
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

  // Absconded alert
  const [abscondedAlert, setAbscondedAlert] = useState<AbscondedTierAlert | null>(null);
  const processedAbscondedRef = useRef<Set<string>>(new Set());
  const [updatingAbsconded, setUpdatingAbsconded] = useState(false);

  /* ── Watch for absconded employees and show confirmation alert ── */
  useEffect(() => {
    const checkAbsconded = async () => {
      const abscondedEmpIds = monitoredEmployees
        .filter(e => e.sponsorship_status === 'absconded')
        .map(e => e.id);

      if (abscondedEmpIds.length === 0) return;

      const newlyAbsconded = abscondedEmpIds.filter(id => !processedAbscondedRef.current.has(id));
      // Find tiers linked to absconded employees that are still "delivered"
      const affectedTiers = tiers.filter(
        t => abscondedEmpIds.includes(t.employee_id) && t.delivery_status === STATUS_DELIVERED
      );

      if (affectedTiers.length === 0) return;

      // Show alert for the first newly absconded employee only
      const firstAffected = affectedTiers[0];
      if (firstAffected && newlyAbsconded.includes(firstAffected.employee_id)) {
        const emp = monitoredEmployees.find(e => e.id === firstAffected.employee_id);
        const assignments = await employeeTierService.getActiveAssignmentWithVehicleByEmployee(firstAffected.employee_id);

        const firstAssignment = assignments?.[0] as { vehicles?: { plate_number?: string | null } } | undefined;
        const plate = firstAssignment?.vehicles?.plate_number || 'غير مسجلة';

        // Collect all tier IDs for this employee that need updating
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

  /* ── Absconded confirmation ── */
  const handleConfirmAbsconded = async () => {
    if (!abscondedAlert) return;
    if (!perms.can_edit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية التعديل', variant: 'destructive' });
      setAbscondedAlert(null);
      return;
    }

    setUpdatingAbsconded(true);
    try {
      // Update all affected tiers for this employee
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

  const buildTierSpreadsheetRows = () => filtered.map((tier) => {
    const platformLabel = apps
      .filter((app) => tier.app_ids.includes(app.id))
      .map((app) => app.name)
      .join('، ');
    return [
      tier.sim_number ?? '',
      empMap[tier.employee_id]?.name ?? '',
      tier.package_type,
      tier.renewal_date,
      statusLabel(tier.delivery_status),
      platformLabel,
    ];
  });

  const downloadTierTemplate = async () => {
    setFileActionsLoading(true);
    try {
      const XLSX = await loadXlsx();
      const ws = XLSX.utils.aoa_to_sheet([EMPLOYEE_TIER_TEMPLATE_HEADERS, ...buildTierSpreadsheetRows()]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'شرائح');
      XLSX.writeFile(wb, 'قالب_استيراد_شرائح_الشركة.xlsx');
      toast({ title: 'تم تحميل القالب' });
    } catch (e) {
      logError('[EmployeeTiers] template download failed', e);
      toast({ title: 'تعذر إنشاء القالب', variant: 'destructive' });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const exportTiersExcel = async () => {
    setFileActionsLoading(true);
    try {
      const XLSX = await loadXlsx();
      const rows = buildTierSpreadsheetRows();
      const ws = XLSX.utils.aoa_to_sheet([EMPLOYEE_TIER_TEMPLATE_HEADERS, ...rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'شرائح');
      XLSX.writeFile(wb, `شرائح_الشركة_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast({ title: 'تم تصدير Excel' });
    } catch (e) {
      logError('[EmployeeTiers] export failed', e);
      toast({ title: 'تعذر التصدير', variant: 'destructive' });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const importTiersExcel = async (file: File) => {
    if (!perms.can_edit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية الاستيراد', variant: 'destructive' });
      return;
    }
    setFileActionsLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const XLSX = await loadXlsx();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      if (matrix.length < 2) {
        toast({ title: 'الملف فارغ أو لا يحتوي بيانات', variant: 'destructive' });
        return;
      }
      const actualHeaders = (matrix[0] || []).map((h) => toCellText(h).trim());
      const headersMatch =
        actualHeaders.length === EMPLOYEE_TIER_TEMPLATE_HEADERS.length &&
        actualHeaders.every((h, i) => h === EMPLOYEE_TIER_TEMPLATE_HEADERS[i]);
      if (!headersMatch) {
        toast({
          title: 'هيكل الأعمدة غير مطابق للقالب',
          description: 'حمّل القالب من «ملفات» ولا تغيّر صف العناوين',
          variant: 'destructive',
        });
        return;
      }
      const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

      const results = await Promise.allSettled(
        validatedRows.map(({ payload }) => employeeTierService.createTier(payload))
      );
      const success = mergeTierImportFailures(results, validatedRows, rowErrors);
      await refetchTiersData();
      toast({
        title: `تم استيراد ${success} شريحة`,
        description: rowErrors.length ? rowErrors.slice(0, 5).join(' · ') : undefined,
        variant: rowErrors.length && success === 0 ? 'destructive' : 'default',
      });
    } catch (e) {
      logError('[EmployeeTiers] import failed', e);
      toast({
        title: 'فشل الاستيراد',
        description: getErrorMessage(e, 'خطأ غير متوقع'),
        variant: 'destructive',
      });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const printTiersTable = () => {
    if (filtered.length === 0) {
      toast({ title: 'لا يوجد بيانات للطباعة' });
      return;
    }
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const trh = document.createElement('tr');
    ['رقم الشريحة', 'المندوب', 'نوع الباقة', 'حالة التسليم', 'تاريخ التجديد', 'المنصات'].forEach((text) => {
      const th = document.createElement('th');
      th.textContent = text;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    filtered.forEach((tier) => {
      const tr = document.createElement('tr');
      const platformLabel =
        apps.filter((a) => tier.app_ids.includes(a.id)).map((a) => a.name).join('، ') || '—';
      const cells = [
        tier.sim_number || '—',
        empMap[tier.employee_id]?.name || '—',
        tier.package_type,
        statusLabel(tier.delivery_status),
        tier.renewal_date,
        platformLabel,
      ];
      cells.forEach((text) => {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    printHtmlTable(table, {
      title: 'شرائح الشركة',
      subtitle: `${filtered.length} سجل — تاريخ الطباعة: ${formatStandardDateTime()}`,
    });
  };

  /* ══════════════ RENDER ══════════════ */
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
