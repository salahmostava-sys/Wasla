import type React from 'react';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import { Search, FolderOpen, LayoutGrid, Table2, FileText, Archive, CheckCircle, Download, FileSpreadsheet, Upload, Printer, Building2 } from 'lucide-react';
import type { SalaryRow } from '@modules/salaries/types/salary.types';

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
  loadJsPdf: () => void;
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
  salaryActionLoading,
  salaryToolbarImportRef,
  onSalaryToolbarImportChange,
  runExportExcel,
  downloadSalaryTemplate,
  openSalaryToolbarImport,
  runPrintTable,
  startBatchZipExport,
  batchQueue,
  batchIndex,
  exportMergedPDF,
  openWpsDialog,
  loadXlsx,
  loadJsPdf,
}: Readonly<SalaryActionsBarProps>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-2xl border border-border/50 shadow-card">
      <input
        ref={salaryToolbarImportRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={onSalaryToolbarImportChange}
      />
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground size-4" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث باسم المندوب أو الوظيفة..."
            className="ps-9 h-9 text-xs bg-muted/30 focus-visible:bg-background border-border/60"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 min-w-32 text-xs bg-muted/30 border-border/60 rounded-xl">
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

      <div className="flex items-center gap-2">
        {pendingCount > 0 && canApprove && (
          <Button
            size="sm"
            variant="outline"
            onClick={approveAll}
            disabled={salaryActionLoading}
            className="gap-1.5 h-9 text-xs border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            <CheckCircle size={14} /> اعتماد الكل ({pendingCount})
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button 
              size="sm" 
              variant="outline" 
              className="gap-1.5 h-9"
              onMouseEnter={() => {
                loadXlsx();
                loadJsPdf();
              }}
            >
              <FolderOpen size={14} /> ملفات
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={runExportExcel} disabled={salaryActionLoading} className="gap-2">
              <Download size={14} /> تصدير Excel
            </DropdownMenuItem>
            <DropdownMenuItem onClick={downloadSalaryTemplate} disabled={salaryActionLoading} className="gap-2">
              <FileSpreadsheet size={14} /> تحميل قالب الاستيراد
            </DropdownMenuItem>
            <DropdownMenuItem onClick={openSalaryToolbarImport} disabled={salaryActionLoading || !canEdit} className="gap-2">
              <Upload size={14} /> استيراد Excel
            </DropdownMenuItem>
            <DropdownMenuItem onClick={runPrintTable} disabled={salaryActionLoading} className="gap-2">
              <Printer size={14} /> طباعة الجدول
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={startBatchZipExport}
              disabled={batchQueue.length > 0}
              className="gap-2"
            >
              <Archive size={14} />
              <span>{batchQueue.length > 0 ? `جارٍ التصدير ${batchIndex}/${batchQueue.length}...` : 'تحميل ZIP كل الكشوف'}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={exportMergedPDF} className="gap-2">
              <FileText size={14} /> PDF مدمج للكل
            </DropdownMenuItem>
            <DropdownMenuItem onClick={openWpsDialog} className="gap-2">
              <Building2 size={14} /> حماية الأجور (WPS / مُدد)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex items-center bg-muted/40 p-0.5 rounded-xl border border-border/50">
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
