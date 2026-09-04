import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { Search, LayoutGrid, Table2, FileText, Archive, CheckCircle, Building2, Send, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { SalaryColumnVisibilityMenu } from './SalaryColumnVisibilityMenu';
import type { SalaryTableColumnDefinition } from '../lib/salaryTableColumns';

interface SalaryActionsBarProps {
  search: string;
  setSearch: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  viewMode: 'table' | 'cards';
  setViewMode: (v: 'table' | 'cards') => void;
  pendingCount: number;
  /** FIX I5: canEdit was passed but ignored — now gates approve-all and import */
  canEdit: boolean;
  canApprove: boolean;
  approveAll: () => void;
  approveAllPending: boolean;
  salaryActionLoading: boolean;
  salaryToolbarImportRef: React.RefObject<HTMLInputElement>;
  onSalaryToolbarImportChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  runExportExcel: () => void;
  downloadSalaryTemplate: () => void;
  openSalaryToolbarImport: () => void;
  runPrintTable: () => void;
  startBatchZipExport: () => void;
  exportMergedPDF: () => void;
  batchQueue: SalaryRow[];
  batchIndex: number;
  openWpsDialog: () => void;
  loadXlsx: () => void;
  onOpenTelegramSlipSend: () => void;
  telegramSlipSendDisabled?: boolean;
  columnDefinitions: SalaryTableColumnDefinition[];
  visibleColumnIds: ReadonlySet<string>;
  isRTL: boolean;
  onColumnVisibilityChange: (columnId: string, visible: boolean) => void;
  onShowAllColumns: () => void;
  onResetColumns: () => void;
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
}

export function SalaryActionsBar({
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  viewMode,
  setViewMode,
  pendingCount,
  canEdit,
  canApprove,
  approveAll,
  approveAllPending,
  salaryActionLoading,
  salaryToolbarImportRef,
  onSalaryToolbarImportChange,
  runExportExcel,
  downloadSalaryTemplate,
  runPrintTable,
  startBatchZipExport,
  batchQueue,
  batchIndex,
  exportMergedPDF,
  openWpsDialog,
  onOpenTelegramSlipSend,
  telegramSlipSendDisabled = false,
  columnDefinitions,
  visibleColumnIds,
  isRTL,
  onColumnVisibilityChange,
  onShowAllColumns,
  onResetColumns,
  zoomLevel = 80,
  onZoomChange,
}: Readonly<SalaryActionsBarProps>) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-3 bg-card p-3 rounded-2xl border border-border/50 shadow-card overflow-x-auto">
      <input
        ref={salaryToolbarImportRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={onSalaryToolbarImportChange}
      />
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="relative flex-1 max-w-xs min-w-[160px]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground size-4" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث باسم المندوب أو الوظيفة..."
            className="ps-9 h-9 text-xs bg-muted/30 focus-within:bg-background border-border/60"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 w-32 shrink-0 text-xs bg-muted/30 border-border/60 rounded-xl">
            <SelectValue placeholder="كل الحالات" />
          </SelectTrigger>
          <SelectContent dir="rtl">
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="draft">مسودة</SelectItem>
            <SelectItem value="approved">معتمد</SelectItem>
            <SelectItem value="paid">مدفوع</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <SalaryColumnVisibilityMenu
          columns={columnDefinitions}
          visibleColumnIds={visibleColumnIds}
          isRTL={isRTL}
          onVisibilityChange={onColumnVisibilityChange}
          onShowAll={onShowAllColumns}
          onReset={onResetColumns}
        />
        {pendingCount > 0 && canApprove && (
          <Button
            size="sm"
            variant="outline"
            onClick={approveAll}
            disabled={salaryActionLoading || approveAllPending}
            className="gap-1.5 h-9 text-xs border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            {approveAllPending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
            {approveAllPending ? 'جارٍ الاعتماد...' : `اعتماد الكل (${pendingCount})`}
          </Button>
        )}
        <FileActionsMenu
          onExport={runExportExcel}
          onDownloadTemplate={downloadSalaryTemplate}
          onImportFile={canEdit ? (file) => {
            const fakeEvent = { target: { files: [file], value: '' } } as unknown as React.ChangeEvent<HTMLInputElement>;
            onSalaryToolbarImportChange(fakeEvent);
          } : undefined}
          onPrint={runPrintTable}
          loading={salaryActionLoading}
          hideImport={!canEdit}
          extraMenuItems={
            <>
              <DropdownMenuItem
                onClick={startBatchZipExport}
                disabled={batchQueue.length > 0}
                className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer"
              >
                <Archive size={14} className="text-muted-foreground shrink-0" />
                <span>{batchQueue.length > 0 ? `جارٍ التصدير ${batchIndex}/${batchQueue.length}...` : 'تحميل ZIP كل الكشوف'}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportMergedPDF} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                <FileText size={14} className="text-muted-foreground shrink-0" />
                <span>PDF مدمج للكل</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={openWpsDialog} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                <Building2 size={14} className="text-muted-foreground shrink-0" />
                <span>حماية الأجور (WPS / مُدد)</span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={telegramSlipSendDisabled} onClick={onOpenTelegramSlipSend} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                <Send size={14} className="text-muted-foreground shrink-0" />
                <span>{t('salarySlipBulkTelegramAction')}</span>
              </DropdownMenuItem>
            </>
          }
        />

        {viewMode === 'table' && onZoomChange && (
          <div className="flex items-center bg-[var(--ds-field-bg)] p-0.5 rounded-xl border border-[var(--ds-field-border)]">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 rounded-lg text-xs"
              onClick={() => onZoomChange(Math.max(65, (zoomLevel ?? 80) - 5))}
              disabled={(zoomLevel ?? 80) <= 65}
              title="تصغير العرض لعرض أعمدة أكثر (Zoom Out)"
              aria-label="تصغير العرض"
            >
              <ZoomOut size={13} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onZoomChange((zoomLevel ?? 80) === 80 ? 100 : 80)}
              className="h-8 px-2 text-xs font-mono font-bold text-foreground hover:bg-muted/60 rounded-lg transition-colors"
              title="انقر للتبديل بين 80% و 100%"
            >
              {zoomLevel ?? 80}%
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 rounded-lg text-xs"
              onClick={() => onZoomChange(Math.min(125, (zoomLevel ?? 80) + 5))}
              disabled={(zoomLevel ?? 80) >= 125}
              title="تكبير العرض (Zoom In)"
              aria-label="تكبير العرض"
            >
              <ZoomIn size={13} />
            </Button>
          </div>
        )}

        <div className="flex items-center bg-[var(--ds-field-bg)] p-0.5 rounded-xl border border-[var(--ds-field-border)]">
          <Button
            size="sm"
            variant={viewMode === 'table' ? 'secondary' : 'ghost'}
            className="h-8 px-2.5 rounded-lg text-xs"
            onClick={() => setViewMode('table')}
          >
            <Table2 size={14} />
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'cards' ? 'secondary' : 'ghost'}
            className="h-8 px-2.5 rounded-lg text-xs"
            onClick={() => setViewMode('cards')}
          >
            <LayoutGrid size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}

interface BatchProgressBarProps {
  batchQueue: SalaryRow[];
  batchIndex: number;
  batchMonth: string;
}

export function BatchProgressBar(props: Readonly<BatchProgressBarProps>) {
  const { batchQueue, batchIndex, batchMonth } = props;

  if (batchQueue.length === 0) return null;

  return (
    <div className="bg-primary/5 border border-primary/20 rounded-xl px-4 py-2.5 flex items-center gap-3">
      <Archive size={14} className="text-primary flex-shrink-0 animate-pulse" />
      <div className="flex-1">
        <div className="flex justify-between text-xs mb-1">
          <span className="text-primary font-medium">جارٍ تجهيز كشوف الرواتب ({batchMonth})</span>
          <span className="text-muted-foreground">{batchIndex} / {batchQueue.length}</span>
        </div>
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${(batchIndex / batchQueue.length) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
