import { useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { getErrorMessage } from '@services/serviceError';
import {
  EMPLOYEE_TIER_TEMPLATE_HEADERS,
  EMPLOYEE_TIER_TEMPLATE_HEADERS_EN,
} from '@shared/lib/employeeTierExcel';
import { formatStandardDateTime } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import { printHtmlTable } from '@shared/lib/printTable';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { useToast } from '@shared/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import {
  collectTierImportValidatedRows,
  mergeTierImportFailures,
  type TierImportMessages,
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
  locale: string = 'ar',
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
      statusLabel(tier.delivery_status, locale),
      platformLabel,
      tier.notes ?? '',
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
  const { t, i18n } = useTranslation();
  const [fileActionsLoading, setFileActionsLoading] = useState(false);
  const isArabic = i18n.language.toLocaleLowerCase('en-US').startsWith('ar');
  const templateHeaders = isArabic ? EMPLOYEE_TIER_TEMPLATE_HEADERS : EMPLOYEE_TIER_TEMPLATE_HEADERS_EN;
  const importMessages: TierImportMessages = {
    headerMismatch: t('communicationsImportHeaderMismatch'),
    requiredFields: (row) => t('communicationsImportRequiredFields', { row }),
    riderNotFound: (row, name) => t('communicationsImportRiderNotFound', { row, name }),
    unknownPlatforms: (row, names) => t('communicationsImportUnknownPlatforms', { row, names }),
    unknownStatus: (row, status) => t('communicationsImportUnknownStatus', { row, status }),
    saveFailed: t('communicationsImportSaveFailed'),
    saveFailure: (row, message) => t('communicationsImportRowFailure', { row, message }),
  };

  const downloadTierTemplate = async () => {
    setFileActionsLoading(true);
    try {
      await downloadAoaWorkbook([
        templateHeaders,
        ...buildTierSpreadsheetRows(tiers, apps, employeeMap, i18n.language),
      ], { sheetName: t('communications'), fileName: isArabic ? 'قالب_استيراد_الاتصالات.xlsx' : 'communications_import_template.xlsx' });
      toast({ title: t('communicationsTemplateDownloaded') });
    } catch (e) {
      logError('[EmployeeTiers] template download failed', e);
      toast({ title: t('communicationsTemplateError'), variant: 'destructive' });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const exportTiersExcel = async () => {
    setFileActionsLoading(true);
    try {
      const rows = buildTierSpreadsheetRows(tiers, apps, employeeMap, i18n.language);
      await downloadAoaWorkbook([templateHeaders, ...rows], {
        sheetName: t('communications'),
        fileName: `${isArabic ? 'الاتصالات' : 'communications'}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      });
      toast({ title: t('communicationsExported') });
    } catch (e) {
      logError('[EmployeeTiers] export failed', e);
      toast({ title: t('communicationsExportError'), variant: 'destructive' });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const importTiersExcel = async (file: File) => {
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoImportPermission'), variant: 'destructive' });
      return;
    }
    setFileActionsLoading(true);
    try {
      const matrix = await readExcelMatrix(await file.arrayBuffer());
      if (matrix.length < 2) {
        toast({ title: t('communicationsFileEmpty'), variant: 'destructive' });
        return;
      }
      const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees, importMessages);
      if (rowErrors.length > 0) {
        toast({
          title: t('communicationsImportValidationError'),
          description: rowErrors.slice(0, 5).join(' · '),
          variant: 'destructive',
        });
        return;
      }

      const results = await Promise.allSettled(
        validatedRows.map(({ payload }) => employeeTierService.createTier(payload))
      );
      const success = mergeTierImportFailures(results, validatedRows, rowErrors, importMessages);
      await refetch();
      toast({
        title: t('communicationsImportedCount', { count: success }),
        description: rowErrors.length ? rowErrors.slice(0, 5).join(' · ') : undefined,
        variant: rowErrors.length && success === 0 ? 'destructive' : 'default',
      });
    } catch (e) {
      logError('[EmployeeTiers] import failed', e);
      toast({
        title: t('communicationsImportError'),
        description: getErrorMessage(e, t('unexpectedError')),
        variant: 'destructive',
      });
    } finally {
      setFileActionsLoading(false);
    }
  };

  const printTiersTable = () => {
    if (tiers.length === 0) {
      toast({ title: t('communicationsNoPrintData') });
      return;
    }
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const trh = document.createElement('tr');
    templateHeaders.forEach((text) => {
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
        statusLabel(tier.delivery_status, i18n.language),
        platformLabel,
        tier.notes || '—',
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
      title: t('communications'),
      subtitle: t('communicationsPrintSubtitle', { count: tiers.length, date: formatStandardDateTime() }),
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
