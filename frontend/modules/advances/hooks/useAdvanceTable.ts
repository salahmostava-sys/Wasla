import { formatStandardDateTime } from '@shared/lib/formatters';

import { useMemo, useRef, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { applyFilters } from '@shared/lib/filterUtils';
import type { FilterState } from '@shared/hooks/useAdvancedFilter';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { printHtmlTable } from '@shared/lib/printTable';
import { ADVANCE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import { advanceService } from '@services/advanceService';
import type { Advance, AdvanceSortField, EmployeeSummary } from '@modules/advances/types/advance.types';
import { calcPaid, calcPending } from '@modules/advances/types/advance.types';

import { downloadAoaWorkbook } from '@shared/lib/xlsx';
import { getErrorMessage } from '@services/serviceError';
import { useAdvanceImport } from './useAdvanceImport';

function buildAdvanceIoRows(advances: Advance[], employeeIds: Set<string>, showWrittenOff: boolean) {
  return advances
    .filter((advance) => employeeIds.has(advance.employee_id) && Boolean(advance.is_written_off) === showWrittenOff)
    .map((advance) => [
      advance.employees?.name ?? '',
      advance.employees?.national_id ?? '',
      advance.amount,
      advance.monthly_amount,
      advance.disbursement_date ?? '',
      advance.first_deduction_month ?? '',
    ]);
}

export interface UseAdvanceTableProps {
  advances: Advance[];
  employees: { id: string; name: string; national_id?: string | null; sponsorship_status?: string | null }[];
  search: string;
  statusFilter: string;
  showWrittenOff: boolean;
  filters: FilterState;
  refetchAdvancesData: () => unknown;
  deleteEmployeeAdvancesId: string | null;
  setDeleteEmployeeAdvancesId: (v: string | null) => void;
  setDeletingEmployeeAdvances: (v: boolean) => void;
}

export function useAdvanceTable({
  advances,
  employees,
  search,
  statusFilter,
  showWrittenOff,
  filters,
  refetchAdvancesData,
  deleteEmployeeAdvancesId,
  setDeleteEmployeeAdvancesId,
  setDeletingEmployeeAdvances
}: UseAdvanceTableProps) {
  const { t, i18n } = useTranslation();
  const tableRef = useRef<HTMLTableElement>(null);
  const [sortField, setSortField] = useState<AdvanceSortField | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: AdvanceSortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const abscondedWithDebt = useMemo(() => {
    return employees
      .filter(e => e.sponsorship_status === 'absconded')
      .map(emp => {
        const empAdvances = advances.filter(a => a.employee_id === emp.id && !a.is_written_off && a.status === 'active');
        const remaining = empAdvances.reduce((sum, adv) => {
          const installments = adv.advance_installments || [];
          const pending = calcPending(installments);
          const paid = calcPaid(installments);
          const fallback = Math.max(adv.amount - paid, 0);
          return sum + (installments.length > 0 ? pending : fallback);
        }, 0);
        const activeIds = empAdvances.map(a => a.id);
        return remaining > 0 ? { ...emp, remaining, activeIds } : null;
      })
      .filter(Boolean) as { id: string; name: string; remaining: number; activeIds: string[] }[];
  }, [employees, advances]);

  const employeeSummaries = useMemo(() => {
    const map = new Map<string, EmployeeSummary>();
    advances.forEach(adv => {
      const empId = adv.employee_id;
      const summaryKey = `${empId}:${Boolean(adv.is_written_off)}`;
      const empName = adv.employees?.name || '—';
      const nationalId = adv.employees?.national_id || '—';
      const installments = adv.advance_installments || [];
      const paid = calcPaid(installments);
      const pending = calcPending(installments);
      const remaining = installments.length > 0 ? pending : Math.max(adv.amount - paid, 0);
      if (!map.has(summaryKey)) {
        map.set(summaryKey, { employeeId: empId, employeeName: empName, nationalId, totalDebt: 0, totalPaid: 0, remaining: 0, activeAdvances: [], allAdvances: [], isWrittenOff: Boolean(adv.is_written_off), latestDisbursementDate: '' });
      }
      const entry = map.get(summaryKey);
      if (!entry) return;
      const disb = adv.disbursement_date ?? '';
      if (disb && disb > entry.latestDisbursementDate) entry.latestDisbursementDate = disb;
      entry.totalDebt += adv.amount;
      entry.totalPaid += paid;
      entry.remaining += remaining;
      entry.allAdvances.push(adv);
      if (adv.status === 'active') entry.activeAdvances.push(adv);
      if (adv.is_written_off) entry.isWrittenOff = true;
    });
    return Array.from(map.values());
  }, [advances]);

  const filtered = useMemo(() => {
    let result = employeeSummaries.filter(s => {
      if (showWrittenOff) return s.isWrittenOff;
      if (s.isWrittenOff) return false;
      const matchSearch = s.employeeName.includes(search) || s.nationalId.includes(search);
      const matchStatus = statusFilter === 'all' ||
        (statusFilter === 'active' && s.activeAdvances.length > 0) ||
        (statusFilter === 'completed' && s.activeAdvances.length === 0 && s.allAdvances.length > 0) ||
        (statusFilter === 'has_debt' && s.remaining > 0);
      return matchSearch && matchStatus;
    });
    if (sortField) {
      result = [...result].sort((a, b) => {
        const aVal = a[sortField];
        const bVal = b[sortField];
        let cmp: number;
        if (typeof aVal === 'string' && typeof bVal === 'string') cmp = aVal.localeCompare(bVal);
        else cmp = ((aVal as number) ?? 0) - ((bVal as number) ?? 0);
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return applyFilters(result as unknown as Record<string, unknown>[], filters, { date_range: 'latestDisbursementDate' }) as unknown as typeof result;
  }, [employeeSummaries, search, statusFilter, sortField, sortDir, showWrittenOff, filters]);

  const grandTotals = useMemo(() => ({
    count: filtered.length,
    totalDebt: filtered.reduce((s, e) => s + e.totalDebt, 0),
    totalPaid: filtered.reduce((s, e) => s + e.totalPaid, 0),
    remaining: filtered.reduce((s, e) => s + e.remaining, 0),
  }), [filtered]);

  const writtenOffTotals = useMemo(() => {
    const wo = employeeSummaries.filter(s => s.isWrittenOff);
    return { count: wo.length, remaining: wo.reduce((s, e) => s + e.remaining, 0) };
  }, [employeeSummaries]);

  const fetchAll = useCallback(() => refetchAdvancesData(), [refetchAdvancesData]);

  const { handleImportAdvances, isImporting } = useAdvanceImport(employees, fetchAll);

  const handleExport = useCallback(async () => {
    const filteredEmployeeIds = new Set(filtered.map((s) => s.employeeId));
    const headerRow = ADVANCE_IO_COLUMNS.map((c) => c.label);
    const rows = buildAdvanceIoRows(advances, filteredEmployeeIds, showWrittenOff);
    await downloadAoaWorkbook([headerRow, ...rows], { sheetName: t('advances'), fileName: `${t('advances')}_${format(new Date(), 'yyyy-MM-dd')}.xlsx` });
  }, [filtered, advances, t, showWrittenOff]);

  const handleTemplate = useCallback(async () => {
    const filteredEmployeeIds = new Set(filtered.map((summary) => summary.employeeId));
    const rows = buildAdvanceIoRows(advances, filteredEmployeeIds, showWrittenOff);
    await downloadAoaWorkbook([ADVANCE_IO_COLUMNS.map((c) => c.label), ...rows], { sheetName: t('advanceTemplateSheet'), fileName: 'template_advances.xlsx' });
  }, [filtered, advances, t, showWrittenOff]);

  const handlePrintTable = useCallback(() => {
    const table = tableRef.current;
    if (!table) return;
    printHtmlTable(table, {
      title: t('advanceReportTitle'),
      subtitle: t('advanceReportSubtitle', { count: filtered.length, date: formatStandardDateTime() }),
      lang: i18n.resolvedLanguage,
      dir: i18n.dir(),
    });
  }, [filtered, t, i18n]);

  const handleDeleteEmployeeAllAdvances = useCallback(async () => {
    if (!deleteEmployeeAdvancesId) return;
    setDeletingEmployeeAdvances(true);
    try {
      const empAdvIds = advances.filter(a => a.employee_id === deleteEmployeeAdvancesId).map(a => a.id);
      if (empAdvIds.length > 0) {
        await advanceService.deleteMany(empAdvIds);
      }
      toast.success(t('advanceDeleteAllSucceeded'));
      setDeleteEmployeeAdvancesId(null);
      fetchAll();
    } catch (e) {
      logError('[Advances] bulk delete failed', e);
      const message = getErrorMessage(e, t('advanceUnexpectedError'));
      toast.error(t('advanceDeleteAllFailed'), { description: message });
    } finally {
      setDeletingEmployeeAdvances(false);
    }
  }, [deleteEmployeeAdvancesId, advances, t, fetchAll, setDeleteEmployeeAdvancesId, setDeletingEmployeeAdvances]);

  return {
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
  };
}
