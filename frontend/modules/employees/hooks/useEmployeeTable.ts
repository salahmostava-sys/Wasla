import { formatStandardDateTime, todayISO } from '@shared/lib/formatters';

import { useCallback, useRef, useEffect } from 'react';
import { cycleSortState } from '@shared/lib/sortTableIndicators';
import {
  employeeService,
  EMPLOYEE_DELETE_BLOCKED_MESSAGE,
  type InlineEmployeeFieldUpdate,
} from '@services/employeeService';
import { getErrorMessage } from '@services/serviceError';
import { auditService } from '@services/auditService';
import { EMPLOYEE_IMPORT_COLUMNS } from '@shared/constants/excelSchemas';
import { printHtmlTable } from '@shared/lib/printTable';
import { getEmployeeCities } from '@modules/employees/lib/employeeUtils';
import { cityLabel } from '@modules/employees/lib/employeeCity';
import {
  employeeCitySummary,
  type Employee,
  type SortDir,
} from '@modules/employees/types/employee.types';

import { downloadAoaWorkbook, downloadJsonWorkbook } from '@shared/lib/xlsx';
import { useUndo } from '@shared/context/UndoContext';
import { useTranslation } from 'react-i18next';
import { runInFlightOperation } from '@shared/lib/inFlightOperations';

const EMPLOYEE_EXPORT_LABEL_KEYS: Record<string, string> = {
  name: 'employeeName', name_en: 'nameEnglish', national_id: 'nationalId', phone: 'phone',
  email: 'email', cities: 'cities', nationality: 'nationality', job_title: 'jobTitle',
  join_date: 'joinDate', birth_date: 'birthDate', probation_end_date: 'probationEndDate',
  residency_expiry: 'residencyExpiry', health_insurance_expiry: 'healthInsuranceExpiry',
  license_expiry: 'licenseExpiry', license_status: 'licenseStatus',
  sponsorship_status: 'sponsorshipStatus', bank_account_number: 'bankAccount', iban: 'IBAN',
  commercial_record: 'commercialRegistration', salary_type: 'salaryType', status: 'employeeStatus',
  qiwa_contract_value: 'qiwaContractValue',
  qiwa_basic_salary: 'qiwaBasicSalary',
  qiwa_housing_allowance: 'qiwaHousingAllowance',
  qiwa_transport_allowance: 'qiwaTransportAllowance',
  qiwa_other_cash_allowances: 'qiwaOtherCashAllowances',
};

const inlineUpdatePatch = (update: InlineEmployeeFieldUpdate): Record<string, unknown> => {
  if (update.field === 'city') {
    return { city: update.value, cities: update.cities };
  }
  return { [update.field]: update.value };
};

const normalizeInlineUpdate = (update: InlineEmployeeFieldUpdate): InlineEmployeeFieldUpdate => {
  const normalizedValue = update.value === '' ? null : update.value;
  if (update.field === 'city') {
    return { field: update.field, value: normalizedValue, cities: update.cities };
  }
  return { field: update.field, value: normalizedValue };
};

const previousInlineUpdate = (
  employee: Employee,
  field: InlineEmployeeFieldUpdate['field'],
): InlineEmployeeFieldUpdate => {
  if (field === 'city') {
    return {
      field,
      value: employee.city ?? null,
      cities: employee.cities ?? null,
    };
  }
  return { field, value: employee[field] ?? null };
};

export function useEmployeeActions(params: {
  data: Employee[];
  setData: React.Dispatch<React.SetStateAction<Employee[]>>;
  filtered: Employee[];
  sortField: string | null;
  setSortField: React.Dispatch<React.SetStateAction<string | null>>;
  sortDir: SortDir;
  setSortDir: React.Dispatch<React.SetStateAction<SortDir>>;
  toast: (opts: { title: string; description?: string; variant?: "default" | "destructive" }) => unknown;
  deleteEmployee: Employee | null;
  setDeleteEmployee: React.Dispatch<React.SetStateAction<Employee | null>>;
  setDeleting: React.Dispatch<React.SetStateAction<boolean>>;
  setActionLoading: React.Dispatch<React.SetStateAction<boolean>>;
  statusDateDialog: { emp: Employee; newStatus: string; label: string } | null;
  statusDate: string;
  setStatusDateSaving: React.Dispatch<React.SetStateAction<boolean>>;
  setStatusDateDialog: React.Dispatch<React.SetStateAction<{ emp: Employee; newStatus: string; label: string } | null>>;
  tableRef: React.RefObject<HTMLTableElement>;
  colFilters: Record<string, string>;
  setColFilters: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  const { t } = useTranslation();
  const {
    data, setData, filtered, sortField, setSortField, sortDir, setSortDir,
    toast, deleteEmployee, setDeleteEmployee, setDeleting,
    setActionLoading,
    statusDateDialog, statusDate, setStatusDateSaving, setStatusDateDialog,
    tableRef, setColFilters,
  } = params;

  const { registerAction } = useUndo();

  // Keep a stable ref to data so saveField doesn't need data as a dep.
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);

  const handleSort = useCallback((field: string) => {
    const next = cycleSortState(sortField, sortDir, field);
    setSortField(next.sortField);
    setSortDir(next.sortDir);
  }, [sortField, sortDir, setSortField, setSortDir]);

  const applyPatch = useCallback((id: string, patch: Record<string, unknown>) => {
    setData(d => d.map(e => (e.id === id ? { ...e, ...patch } : e)));
  }, [setData]);

  const saveField = useCallback(async (id: string, update: InlineEmployeeFieldUpdate) => {
    const prev = dataRef.current.find(e => e.id === id);
    const normalizedUpdate = normalizeInlineUpdate(update);
    const updatePatch = inlineUpdatePatch(normalizedUpdate);
    applyPatch(id, updatePatch);
    try {
      await employeeService.updateInlineEmployeeField(id, normalizedUpdate);
      // Register undo action after successful save
      if (prev) {
        const revertRow = async () => {
          const revertUpdate = previousInlineUpdate(prev, normalizedUpdate.field);
          const revertPatch = inlineUpdatePatch(revertUpdate);
          applyPatch(id, revertPatch);
          await employeeService.updateInlineEmployeeField(id, revertUpdate);
        };
        registerAction({
          description: t('employeeFieldUpdated', { name: prev.name, field: normalizedUpdate.field }),
          undoCommand: revertRow,
          showToast: false,
        });
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('saveEditFailed'));
      if (prev) applyPatch(id, prev);
      toast({ title: t('saveError'), description: message, variant: 'destructive' });
    }
  }, [toast, registerAction, applyPatch, t]);


  const handleSaveStatusWithDate = async () => {
    if (!statusDateDialog) return;
    setStatusDateSaving(true);
    const updatePatch: Record<string, unknown> = {
      sponsorship_status: statusDateDialog.newStatus,
    };
    if (
      statusDateDialog.newStatus === 'absconded' || statusDateDialog.newStatus === 'terminated'
    ) {
      updatePatch.probation_end_date = statusDate;
    }
    const previousEmployee = dataRef.current.find((employee) => employee.id === statusDateDialog.emp.id);
    applyPatch(statusDateDialog.emp.id, updatePatch);
    try {
      await employeeService.updateEmployee(statusDateDialog.emp.id, updatePatch);
      toast({
        title: t('statusUpdatedTo', { status: statusDateDialog.label }),
        description: t('selectedDate', { date: statusDate }),
      });
    } catch (error: unknown) {
      if (previousEmployee) applyPatch(statusDateDialog.emp.id, previousEmployee);
      toast({
        title: t('saveError'),
        description: getErrorMessage(error, t('saveEditFailed')),
        variant: 'destructive',
      });
    }
    setStatusDateSaving(false);
    setStatusDateDialog(null);
  };

  const handleDelete = useCallback(async () => {
    if (!deleteEmployee) return;
    const target = deleteEmployee;
    await runInFlightOperation(`deleteEmployee:${target.id}`, async () => {
      setDeleting(true);
      try {
        await employeeService.deleteById(target.id);
        setData(d => d.filter(e => e.id !== target.id));
        toast({ title: t('deleted'), description: target.name });
      } catch (err: unknown) {
        const message = getErrorMessage(err, t('employeeDeleteFailed'));
        const blocked = message === EMPLOYEE_DELETE_BLOCKED_MESSAGE;
        toast({
          title: blocked ? t('deleteNotAllowed') : t('errorDeleting'),
          description: message,
          variant: 'destructive',
        });
      } finally {
        setDeleting(false);
        setDeleteEmployee(null);
      }
    });
  }, [deleteEmployee, setData, setDeleteEmployee, setDeleting, toast, t]);

  const setColFilter = useCallback((key: string, value: string) => {
    setColFilters(prev => {
      const next = { ...prev };
      if (!value || value === 'all') delete next[key];
      else next[key] = value;
      return next;
    });
  }, [setColFilters]);

  const buildEmployeeIoRows = () => filtered.map((employee) => ({
    name: employee.name ?? '',
    name_en: employee.name_en ?? '',
    national_id: employee.national_id ?? '',
    phone: employee.phone ?? '',
    email: employee.email ?? '',
    cities: employeeCitySummary(employee, ''),
    nationality: employee.nationality ?? '',
    job_title: employee.job_title ?? '',
    join_date: employee.join_date ?? '',
    birth_date: employee.birth_date ?? '',
    probation_end_date: employee.probation_end_date ?? '',
    residency_expiry: employee.residency_expiry ?? '',
    health_insurance_expiry: employee.health_insurance_expiry ?? '',
    license_expiry: employee.license_expiry ?? '',
    license_status: employee.license_status ?? '',
    sponsorship_status: employee.sponsorship_status ?? '',
    bank_account_number: employee.bank_account_number ?? '',
    iban: employee.iban ?? '',
    commercial_record: employee.commercial_record ?? '',
    qiwa_basic_salary: employee.qiwa_basic_salary ?? '',
    qiwa_housing_allowance: employee.qiwa_housing_allowance ?? '',
    qiwa_transport_allowance: employee.qiwa_transport_allowance ?? '',
    qiwa_other_cash_allowances: employee.qiwa_other_cash_allowances ?? '',
    qiwa_contract_value: employee.qiwa_contract_value ?? '',
    salary_type: employee.salary_type || 'shift',
    status: employee.status || 'active',
  }));

  const handleExport = async () => {
    const rows = buildEmployeeIoRows();
    const headerRow = EMPLOYEE_IMPORT_COLUMNS.map((column) => t(EMPLOYEE_EXPORT_LABEL_KEYS[column.key] ?? column.label));
    const aoaRows = rows.map((row) => EMPLOYEE_IMPORT_COLUMNS.map((column) => row[column.key]));
    await downloadAoaWorkbook([headerRow, ...aoaRows], { sheetName: t('employeeDataSheet'), fileName: `${t('employeeDataFile')}_${todayISO()}.xlsx` });
  };

  const handleFastExport = async () => {
    const branch = undefined;
    const search = undefined;
    const status = undefined;

    let out: Array<{
      name: string;
      national_id: string | null;
      phone: string | null;
      city: string | null;
      cities?: string[] | null;
      status: string;
      sponsorship_status: string | null;
      license_status: string | null;
      residency_expiry: string | null;
      join_date: string | null;
      job_title: string | null;
      qiwa_contract_value: number | null;
    }>;
    try {
      out = (await employeeService.exportEmployees({ filters: { branch, search, status } })) as typeof out;
    } catch (e: unknown) {
      const message = getErrorMessage(e, t('exportFailed'));
      toast({ title: t('error'), description: message, variant: 'destructive' });
      return;
    }

    const rows = out.map((e, i) => ({
      '#': i + 1,
      [t('employeeName')]: e.name ?? '',
      [t('nationalId')]: e.national_id ?? '',
      [t('phone')]: e.phone ?? '',
      [t('cities')]: getEmployeeCities(e).map((city) => city === 'makkah' || city === 'jeddah' ? t(city) : cityLabel(city, city)).join(', '),
      [t('employeeStatus')]: e.status ?? '',
      [t('sponsorshipStatus')]: e.sponsorship_status ?? '',
      [t('licenseStatus')]: e.license_status ?? '',
      [t('residencyExpiry')]: e.residency_expiry ?? '',
      [t('joinDate')]: e.join_date ?? '',
      [t('jobTitle')]: e.job_title ?? '',
      [t('qiwaContractValue')]: e.qiwa_contract_value ?? '',
    }));
    await downloadJsonWorkbook(rows, { sheetName: 'Employees', fileName: `employees_fast_${todayISO()}.xlsx` });

    await auditService.logAdminAction({
      action: 'employees.export',
      table_name: 'employees',
      record_id: null,
      meta: { total: out.length, branch: branch ?? null, status: status ?? null, search: search ?? null },
    });
      toast({ title: t('exportCompleted'), description: t('rowsProcessed', { count: out.length }) });
  };

  const handleTemplate = async () => {
    const rows = buildEmployeeIoRows();
    const aoaRows = rows.map((row) => EMPLOYEE_IMPORT_COLUMNS.map((column) => row[column.key]));
    await downloadAoaWorkbook([EMPLOYEE_IMPORT_COLUMNS.map((column) => column.label), ...aoaRows], { sheetName: t('template'), fileName: 'import_template.xlsx' });
  };

  const handlePrint = () => {
    const table = tableRef.current;
    if (!table) return;
    printHtmlTable(table, {
      title: t('employeeDataSheet'),
      subtitle: t('printEmployeeTotal', { count: filtered.length, date: formatStandardDateTime() }),
    });
  };

  const runExportDetailed = async () => {
    setActionLoading(true);
    try {
      await handleExport();
      toast({ title: t('exportCompleted'), description: t('rowsProcessed', { count: filtered.length }) });
    } catch (e: unknown) {
      toast({
        title: t('exportFailed'),
        description: getErrorMessage(e, t('invalidFileOrData')),
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const runTemplateDownload = async () => {
    setActionLoading(true);
    try {
      await handleTemplate();
      toast({ title: t('downloadCompleted'), description: t('importTemplateDownloaded') });
    } catch (e: unknown) {
      toast({
        title: t('downloadFailed'),
        description: getErrorMessage(e, t('templateCreationFailed')),
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const runPrintDetailed = async () => {
    setActionLoading(true);
    try {
      handlePrint();
    } finally {
      setActionLoading(false);
    }
  };

  const runFastExportWrapped = async () => {
    setActionLoading(true);
    try {
      await handleFastExport();
    } finally {
      setActionLoading(false);
    }
  };

  return {
    handleSort, saveField, handleSaveStatusWithDate, handleDelete,
    setColFilter, handleExport, handleFastExport, handleTemplate,
    handlePrint, runExportDetailed, runTemplateDownload, runPrintDetailed,
    runFastExportWrapped,
  };
}
