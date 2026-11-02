import type { TFunction } from 'i18next';
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import {
  Search,
  LayoutGrid,
  Table2,
  Download,
  CheckCircle,
  Building2,
  Send,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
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
  function renderSalaryViewModes() {
    return (
      <div className="flex items-center bg-[var(--ds-field-bg)] p-0.5 rounded-xl border border-[var(--ds-field-border)]">
        <Button
          size="sm"
          variant={viewMode === 'table' ? 'secondary' : 'ghost'}
          className="h-8 px-2.5 rounded-lg text-xs"
          onClick={() => setViewMode('table')}
          aria-label={t('formUiTableView')}
          aria-pressed={viewMode === 'table'}
        >
          <Table2 size={14} />
        </Button>
        <Button
          size="sm"
          variant={viewMode === 'cards' ? 'secondary' : 'ghost'}
          className="h-8 px-2.5 rounded-lg text-xs"
          onClick={() => setViewMode('cards')}
          aria-label={t('formUiCardsView')}
          aria-pressed={viewMode === 'cards'}
        >
          <LayoutGrid size={14} />
        </Button>
      </div>
    );
  }

  function renderSalaryStatusFilter() {
    return (
      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger
          aria-label={t('formUiSalaryStatusFilter')}
          className="h-9 w-32 shrink-0 text-xs bg-muted/30 border-border/60 rounded-xl"
        >
          <SelectValue placeholder={t('formUiAllStatuses')} />
        </SelectTrigger>
        <SelectContent dir={isRTL ? 'rtl' : 'ltr'}>
          <SelectItem value="all">{t('formUiAllStatuses')}</SelectItem>
          <SelectItem value="draft">{t('formUiDraft')}</SelectItem>
          <SelectItem value="approved">{t('formUiApproved')}</SelectItem>
          <SelectItem value="paid">{t('formUiPaid')}</SelectItem>
        </SelectContent>
      </Select>
    );
  }

  return (
    <div className="relative flex flex-col items-stretch justify-between gap-3 bg-card p-3 rounded-lg border border-border/50 shadow-card xl:flex-row xl:flex-wrap xl:items-center">
      <input
        ref={salaryToolbarImportRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={onSalaryToolbarImportChange}
      />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="relative flex-1 max-w-xs min-w-[160px]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground size-4" />
          <Input
            value={search}
            aria-label={t('formUiSalarySearch')}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('formUiSalarySearch')}
            className="ps-9 h-9 text-xs bg-muted/30 focus-within:bg-background border-border/60"
          />
        </div>

        {renderSalaryStatusFilter()}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <SalaryColumnVisibilityMenu
          columns={columnDefinitions}
          visibleColumnIds={visibleColumnIds}
          isRTL={isRTL}
          onVisibilityChange={onColumnVisibilityChange}
          onShowAll={onShowAllColumns}
          onReset={onResetColumns}
        />
        <SalaryApproveAll
          pendingCount={pendingCount}
          canApprove={canApprove}
          approveAll={approveAll}
          salaryActionLoading={salaryActionLoading}
          approveAllPending={approveAllPending}
        />
        <FileActionsMenu
          onExport={runExportExcel}
          onDownloadTemplate={downloadSalaryTemplate}
          onImportFile={
            canEdit
              ? (file) => {
                  const fakeEvent = {
                    target: { files: [file], value: '' },
                  } as unknown as React.ChangeEvent<HTMLInputElement>;
                  onSalaryToolbarImportChange(fakeEvent);
                }
              : undefined
          }
          onPrint={runPrintTable}
          loading={salaryActionLoading}
          hideImport={!canEdit}
          extraMenuItems={salaryExtraMenuItems(
            {
              startBatchZipExport,
              batchQueue,
              batchIndex,
              openWpsDialog,
              telegramSlipSendDisabled,
              onOpenTelegramSlipSend,
            },
            t,
          )}
        />

        <SalaryTableZoom viewMode={viewMode} onZoomChange={onZoomChange} zoomLevel={zoomLevel} />

        {renderSalaryViewModes()}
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
  const { t } = useTranslation();

  if (batchQueue.length === 0) return null;

  return (
    <div className="bg-primary/5 border border-primary/20 rounded-xl px-4 py-2.5 flex items-center gap-3">
      <Download size={14} className="text-primary flex-shrink-0 motion-safe:animate-pulse" />
      <div className="flex-1">
        <div className="flex justify-between text-xs mb-1">
          <span className="text-primary font-medium">
            {t('formUiPreparingSlips', { month: batchMonth })}
          </span>
          <span className="text-muted-foreground">
            {batchIndex} / {batchQueue.length}
          </span>
        </div>
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full w-full origin-left rtl:origin-right bg-primary rounded-full transition-transform duration-300 motion-reduce:transition-none"
            style={{ transform: `scaleX(${batchIndex / batchQueue.length})` }}
          />
        </div>
      </div>
    </div>
  );
}

function SalaryApproveAll({
  pendingCount,
  canApprove,
  approveAll,
  salaryActionLoading,
  approveAllPending,
}: Readonly<
  Pick<
    SalaryActionsBarProps,
    'pendingCount' | 'canApprove' | 'approveAll' | 'salaryActionLoading' | 'approveAllPending'
  >
>) {
  const { t } = useTranslation();
  const canApprovePending = pendingCount > 0 && canApprove;
  const label = approveAllPending
    ? t('formUiApproving')
    : t('formUiApproveAll', { pending: pendingCount });
  return (
    canApprovePending && (
      <Button
        size="sm"
        variant="outline"
        onClick={approveAll}
        disabled={salaryActionLoading || approveAllPending}
        className="gap-1.5 h-9 text-xs border-success/30 text-success hover:bg-success/20 "
      >
        <SalaryApprovalIcon pending={approveAllPending} />
        {label}
      </Button>
    )
  );
}

function SalaryApprovalIcon({ pending }: Readonly<{ pending: boolean }>) {
  return pending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />;
}

function SalaryTableZoom({
  viewMode,
  onZoomChange,
  zoomLevel,
}: Readonly<Pick<SalaryActionsBarProps, 'viewMode' | 'onZoomChange' | 'zoomLevel'>>) {
  const { t } = useTranslation();
  const zoom = zoomLevel ?? 80;
  return (
    viewMode === 'table' &&
    onZoomChange && (
      <div className="flex items-center bg-[var(--ds-field-bg)] p-0.5 rounded-xl border border-[var(--ds-field-border)]">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0 rounded-lg text-xs"
          onClick={() => onZoomChange(Math.max(65, zoom - 5))}
          disabled={zoom <= 65}
          title={t('formUiZoomOutHint')}
          aria-label={t('formUiZoomOut')}
        >
          <ZoomOut size={13} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onZoomChange(zoom === 80 ? 100 : 80)}
          className="h-8 px-2 text-xs font-mono font-bold text-foreground hover:bg-muted/60 rounded-lg transition-colors"
          title={t('formUiZoomToggle')}
        >
          {zoom}%
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0 rounded-lg text-xs"
          onClick={() => onZoomChange(Math.min(125, zoom + 5))}
          disabled={zoom >= 125}
          title={t('formUiZoomInHint')}
          aria-label={t('formUiZoomIn')}
        >
          <ZoomIn size={13} />
        </Button>
      </div>
    )
  );
}

function salaryExtraMenuItems(
  {
    startBatchZipExport,
    batchQueue,
    batchIndex,
    openWpsDialog,
    telegramSlipSendDisabled,
    onOpenTelegramSlipSend,
  }: Readonly<
    Pick<
      SalaryActionsBarProps,
      | 'startBatchZipExport'
      | 'batchQueue'
      | 'batchIndex'
      | 'openWpsDialog'
      | 'telegramSlipSendDisabled'
      | 'onOpenTelegramSlipSend'
    >
  >,
  t: TFunction,
) {
  return (
    <>
      <DropdownMenuItem
        onClick={startBatchZipExport}
        disabled={batchQueue.length > 0}
        className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer"
      >
        <Download size={14} className="text-muted-foreground shrink-0" />
        <span>
          {batchQueue.length > 0
            ? t('formUiExportProgress', { index: batchIndex, total: batchQueue.length })
            : t('formUiDownloadAllZip')}
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={openWpsDialog}
        className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer"
      >
        <Building2 size={14} className="text-muted-foreground shrink-0" />
        <span>{t('formUiWps')}</span>
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={telegramSlipSendDisabled}
        onClick={onOpenTelegramSlipSend}
        className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer"
      >
        <Send size={14} className="text-muted-foreground shrink-0" />
        <span>{t('salarySlipBulkTelegramAction')}</span>
      </DropdownMenuItem>
    </>
  );
}
