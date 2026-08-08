import { useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { getErrorMessage } from '@services/serviceError';
import { EMPLOYEE_TIER_TEMPLATE_HEADERS } from '@shared/lib/employeeTierExcel';
import { formatStandardDateTime } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import { printHtmlTable } from '@shared/lib/printTable';
import { toCellText } from '@shared/lib/text';
import { loadXlsx } from '@shared/lib/xlsx';
import { useToast } from '@shared/hooks/use-toast';
import {
  collectTierImportValidatedRows,
  mergeTierImportFailures,
} from '@modules/employees/lib/tierImport';
import {
  statusLabel,
  type AppRow,
  type Employee,
  type TierRow,
} from '@modules/employees/types/tier.types';

interface UseTierFileActionsOptions {
  tiers: TierRow[];
  apps: AppRow[];
  employees: Employee[];
  employeeMap: Record<string, Employee>;
  canEdit: boolean;
  refetch: () => Promise<unknown>;
}

export function buildTierSpreadsheetRows(
  tiers: TierRow[],
  apps: AppRow[],
  employeeMap: Record<string, Employee>,
) {
  return tiers.map((tier) => {
    const platformLabel = apps
      .filter((app) => tier.app_ids.includes(app.id))
      .map((app) => app.name)
      .join('، ');
    return [
      tier.sim_number ?? '',
      employeeMap[tier.employee_id]?.name ?? '',
      tier.package_type,
      tier.renewal_date,
      statusLabel(tier.delivery_status),
      platformLabel,
    ];
  });
}

export function useTierFileActions({
  tiers,
  apps,
  employees,
  employeeMap,
  canEdit,
  refetch,
}: Readonly<UseTierFileActionsOptions>) {
  const { toast } = useToast();
  const [fileActionsLoading, setFileActionsLoading] = useState(false);

  const downloadTierTemplate = async () => {
    setFileActionsLoading(true);
    try {
      const XLSX = await loadXlsx();
      const ws = XLSX.utils.aoa_to_sheet([
        EMPLOYEE_TIER_TEMPLATE_HEADERS,
        ...buildTierSpreadsheetRows(tiers, apps, employeeMap),
      ]);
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
      const rows = buildTierSpreadsheetRows(tiers, apps, employeeMap);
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
    if (!canEdit) {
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
      await refetch();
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
    if (tiers.length === 0) {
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
    tiers.forEach((tier) => {
      const tr = document.createElement('tr');
      const platformLabel =
        apps.filter((a) => tier.app_ids.includes(a.id)).map((a) => a.name).join('، ') || '—';
      const cells = [
        tier.sim_number || '—',
        employeeMap[tier.employee_id]?.name || '—',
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
      subtitle: `${tiers.length} سجل — تاريخ الطباعة: ${formatStandardDateTime()}`,
    });
  };
  return {
    fileActionsLoading,
    downloadTierTemplate,
    exportTiersExcel,
    importTiersExcel,
    printTiersTable,
  };
}
