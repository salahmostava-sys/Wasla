import type React from 'react';
import { Plus, Columns, Filter, Building2, X, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { cityLabel } from '@modules/employees/lib/employeeCity';
import {
  DropdownMenu, DropdownMenuContent,
  DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuCheckboxItem, DropdownMenuLabel,
} from '@shared/components/ui/dropdown-menu';
import { DataTableActions } from '@shared/components/table/DataTableActions';
import { TableToolbar, TableToolbarGroup, TableToolbarPrimary } from '@shared/components/table/TableToolbar';
import { ALL_COLUMNS } from '@modules/employees/lib/employeeColumns';
import type { ColKey, UploadReport, UploadLiveStats } from '@modules/employees/types/employee.types';

type EmployeeActionsBarProps = {
  actionLoading: boolean;
  permissions: { can_edit: boolean };
  onExport: () => Promise<void>;
  onDownloadTemplate: () => Promise<void>;
  onPrint: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  visibleCols: Set<ColKey>;
  setVisibleCols: React.Dispatch<React.SetStateAction<Set<ColKey>>>;
  onAddEmployee: () => void;
  onManageCommercialRecords: () => void;
  isUploading: boolean;
  uploadReport: UploadReport | null;
  setUploadReport: React.Dispatch<React.SetStateAction<UploadReport | null>>;
  uploadProgress: number;
  uploadLiveStats: UploadLiveStats;
  hasActiveFilters: boolean;
  colFilters: Record<string, string>;
  setColFilter: (key: string, value: string) => void;
  setColFilters: React.Dispatch<React.SetStateAction<Record<string, string>>>;
};

export function EmployeeActionsBar({
  actionLoading, permissions,
  onExport, onDownloadTemplate, onPrint, onImportFile,
  visibleCols, setVisibleCols,
  onAddEmployee,
  onManageCommercialRecords,
  isUploading, uploadReport, setUploadReport,
  uploadProgress, uploadLiveStats,
  hasActiveFilters, colFilters, setColFilter, setColFilters,
}: Readonly<EmployeeActionsBarProps>) {
  const { t } = useTranslation();
  let floatingUploadBody: React.ReactNode = null;
  if (isUploading) {
    floatingUploadBody = (
      <>
        <div className="text-xs text-muted-foreground">
          {t('processedNames')} <span className="font-semibold text-foreground">{uploadLiveStats.processedNames}</span> / {uploadLiveStats.totalNames}
        </div>
        {uploadLiveStats.currentName && (
          <div className="text-xs text-muted-foreground truncate">
            {t('processingNow')} <span className="text-foreground font-medium">{uploadLiveStats.currentName}</span>
          </div>
        )}
        <div
          className="h-2 w-full rounded-full bg-muted overflow-hidden"
          role="progressbar"
          aria-label={t('employeeDocumentsProgress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={uploadProgress}
        >
          <div className="h-full rounded-full bg-primary transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
        </div>
        <div className="text-xs font-semibold text-foreground text-end">{uploadProgress}%</div>
      </>
    );
  } else if (uploadReport) {
    floatingUploadBody = (
      <div className="space-y-2 text-xs">
        <div className="grid grid-cols-3 gap-1">
          <div className="rounded bg-muted/40 px-2 py-1 text-center">{t('processedCount', { count: uploadReport.totalProcessed })}</div>
          <div className="rounded bg-emerald-50 text-emerald-700 px-2 py-1 text-center dark:bg-emerald-950/40 dark:text-emerald-300">{t('successCount', { count: uploadReport.successfulRows })}</div>
          <div className="rounded bg-rose-50 text-rose-700 px-2 py-1 text-center dark:bg-rose-950/40 dark:text-rose-300">{t('failureCount', { count: uploadReport.failedRows })}</div>
        </div>
        {uploadReport.errors.length > 0 && (
          <div className="max-h-36 overflow-y-auto rounded border border-rose-200 bg-rose-50/40 p-2 space-y-1 dark:border-rose-700/60 dark:bg-rose-950/30">
            {uploadReport.errors.map((error) => (
              <div key={error.rowIndex} className="text-rose-700 dark:text-rose-300">
                {t('rowIssue', { row: error.rowIndex, issue: error.issue })}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <TableToolbar ariaLabel={t('employeesToolbarLabel')} className="gap-2 px-0 py-0">
        <TableToolbarGroup className="w-full gap-2 lg:flex-nowrap">
          <TableToolbarPrimary className="relative w-full sm:w-60 sm:min-w-56 sm:flex-none lg:w-72">
            <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              aria-label={t('searchEmployee')}
              placeholder={t('searchEmployeePlaceholder')}
              value={colFilters.name ?? ''}
              onChange={e => setColFilter('name', e.target.value)}
              className="h-11 w-full ps-9 pe-3 text-xs shadow-xs sm:h-9"
            />
          </TableToolbarPrimary>

          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            <DataTableActions
              loading={actionLoading}
              onExport={onExport}
              onDownloadTemplate={onDownloadTemplate}
              onPrint={onPrint}
              onImportFile={onImportFile}
              hideImport={!permissions.can_edit}
            />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-11 gap-1.5 text-xs font-semibold sm:h-9">
                  <Columns size={14} aria-hidden /> {t('columns')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
                <DropdownMenuLabel>{t('showHideColumns')}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {ALL_COLUMNS.map(col => (
                  <DropdownMenuCheckboxItem
                    key={col.key}
                    checked={visibleCols.has(col.key)}
                    onCheckedChange={checked => {
                      setVisibleCols(prev => {
                        if (!checked && prev.size <= 1) return prev;
                        const next = new Set(prev);
                        if (checked) next.add(col.key); else next.delete(col.key);
                        return next;
                      });
                    }}
                  >
                    {t(col.labelKey)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {permissions.can_edit && (
              <>
                <Button variant="outline" size="sm" onClick={onManageCommercialRecords} className="h-11 gap-1.5 text-xs font-semibold sm:h-9">
                  <Building2 size={14} aria-hidden /> {t('commercialRecords')}
                </Button>

                <Button size="sm" onClick={onAddEmployee} className="h-11 gap-1.5 text-xs font-bold bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 sm:h-9">
                  <Plus size={14} aria-hidden /> {t('addEmployeeAction')}
                </Button>
              </>
            )}
          </div>
        </TableToolbarGroup>
      </TableToolbar>

      {(isUploading || uploadReport) && (
        <div className="fixed bottom-4 start-4 z-50 w-[min(92vw,420px)] border border-border/70 bg-card shadow-2xl p-3 space-y-2 rounded-2xl" role="status" aria-live="polite">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">{t('templateUploadStatus')}</p>
            {uploadReport && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                onClick={() => setUploadReport(null)}
              >
                {t('close')}
              </Button>
            )}
          </div>
          {floatingUploadBody}
        </div>
      )}

      {/* Active filters summary */}
      {hasActiveFilters && (
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-xs text-muted-foreground flex items-center gap-1"><Filter size={12} aria-hidden="true" /> {t('activeFilters')}</span>
          {Object.entries(colFilters).map(([key, val]) => {
            const column = ALL_COLUMNS.find(c => c.key === key);
            const colLabel = column ? t(column.labelKey) : key;
            const kafalaLabels: Record<string, string> = {
              sponsored: t('sponsored'),
              not_sponsored: t('notSponsored'),
              absconded: t('absconded'),
              terminated: t('terminated'),
            };
            let displayVal: string;
            if (key === 'city') {
              displayVal = val.split(',').map((v) => cityLabel(v.trim(), v.trim())).join('، ');
            } else if (key === 'sponsorship_status') {
              displayVal = val.split(',').map((v) => kafalaLabels[v.trim()] ?? v).join('، ');
            } else {
              displayVal = val;
            }
            return (
              <span key={key} className="inline-flex items-center gap-1 text-xs bg-primary/10 text-primary px-2.5 py-1 rounded-full border border-primary/20">
                <span>{colLabel}: {displayVal}</span>
                <Button variant="ghost" type="button" aria-label={`${t('removeFilter')}: ${colLabel}`} onClick={() => setColFilter(key, '')} className="hover:bg-destructive/20 hover:text-destructive inline-flex h-4 w-4 p-0 items-center justify-center rounded-full transition-colors ms-0.5 text-primary hover:text-destructive"><X size={10} /></Button>
              </span>
            );
          })}
          <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setColFilters({})}>
            {t('clearAll')}
          </Button>
        </div>
      )}

    </>
  );
}
