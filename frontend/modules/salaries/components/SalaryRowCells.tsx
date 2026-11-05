import type React from 'react';
import { memo } from 'react';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';
import { Button } from '@shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { CheckCircle, Printer, AlertTriangle, Loader2, Undo, BadgeCheck } from 'lucide-react';
import type { CustomColumn } from '@shared/hooks/useAppColors';
import { fixedSalaryColumnWidth as fixedWidth, salaryTableCellClass as tdClass, salaryTableFrozenWidth as FROZEN_WIDTH, getPayrollColumnTone, type SalaryCustomColumn } from '@modules/salaries/components/salaryTableLayout';
import { getSalaryStickyOffsets, SALARY_COLUMN_IDS, type SalaryTableColumnDefinition } from '@modules/salaries/lib/salaryTableColumns';
import {
  EditableCell,
  PlatformOrderCell,
  CustomPayrollCell,
} from '@modules/salaries/components/SalaryTableCells';
import { OrderDetailsModal } from '@modules/salaries/components/OrderDetailsModal';
import { getSalaryJobTitleDisplay, shortEmployeeName } from '@modules/salaries/lib/salaryConstants';
import type { SalaryRow, SchemeData, SortDir } from '@modules/salaries/types/salary.types';
import { hasPlatformActivity } from '@modules/salaries/lib/salaryUtils';
import { getSalaryApprovalBlockReason } from '@modules/salaries/lib/salaryDomain';
import type { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type { SalarySlipPayrollDeliveryStatus } from '@services/telegramService';
import { SalarySlipTelegramStatusBadge } from './SalarySlipTelegramStatusBadge';
import { SalaryPaymentMethodCell } from './SalaryPaymentMethodCell';
import type { SalaryRowOperation } from '../hooks/useSalaryPersistence';
import { useTl } from '@app/i18n/literals';

// ── Props ─────────────────────────────────────────────────────────────────────
export interface SalaryTableProps {
  loadingData: boolean;
  rows: SalaryRow[];
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => ReturnType<typeof computeSalaryRow>;
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string; cellBg: string; valueColor: string; focusBorder: string }>;
  appCustomColumns: Record<string, CustomColumn[]>;
  columnDefinitions?: SalaryTableColumnDefinition[];
  visibleColumnIds?: ReadonlySet<string>;
  empPlatformScheme: Record<string, Record<string, SchemeData | null>>;
  sortField: string | null;
  sortDir: SortDir;
  handleSort: (field: string) => void;
  updateRow: (id: string, patch: Partial<SalaryRow>) => void;
  updatePlatformOrders: (id: string, platform: string, value: number) => void;
  approveRow: (id: string) => void;
  unapproveRow: (id: string) => void;
  pendingRowOperations: Readonly<Record<string, SalaryRowOperation>>;
  approveAllPending: boolean;
  markAsPaid: (row: SalaryRow) => void;
  editingCell: { rowId: string; platform: string } | null;
  setEditingCell: React.Dispatch<React.SetStateAction<{ rowId: string; platform: string } | null>>;
  setPayslipRow: React.Dispatch<React.SetStateAction<SalaryRow | null>>;
  telegramDeliveryStatusByEmployee: Record<string, SalarySlipPayrollDeliveryStatus>;
  persistEmployeePaymentMethod: (row: SalaryRow, next: 'bank' | 'cash') => void;
  employeeFieldSaving: string | null;
  openEmployeeDetail: (row: SalaryRow) => void;
  /** Approval and payment use separate server-enforced permissions. */
  canApprove: boolean;
  canPay: boolean;
  isRTL: boolean;
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
}

// ── Row renderer — memoized to prevent re-renders on scroll ──────────────────
// Wrapped in React.memo so a row only re-renders when its own data changes,
// not when a sibling row scrolls into/out of view.
export const SalaryRowCells = memo(function SalaryRowCells({
  r,
  rowIdx,
  c,
  platforms,
  platformColors,
  appCustomColumns: _appCustomColumns,
  allCustomCols,
  empPlatformScheme,
  editingPlatform,
  setEditingCell,
  updateRow,
  updatePlatformOrders,
  approveRow,
  unapproveRow,
  pendingRowOperations,
  approveAllPending,
  markAsPaid,
  setPayslipRow,
  telegramDeliveryStatusByEmployee,
  persistEmployeePaymentMethod,
  employeeFieldSaving,
  openEmployeeDetail,
  canApprove,
  canPay,
  isRTL,
  visibleColumnIds,
  stickyOffsets,
}: {
  r: SalaryRow;
  rowIdx: number;
  c: ReturnType<SalaryTableProps['computeRow']>;
  platforms: string[];
  platformColors: SalaryTableProps['platformColors'];
  appCustomColumns: SalaryTableProps['appCustomColumns'];
  allCustomCols: SalaryCustomColumn[];
  empPlatformScheme: SalaryTableProps['empPlatformScheme'];
  /** The platform being edited in this row, or null. Passing this instead of the
   *  table-wide `editingCell` lets the memo skip rows the edit does not touch. */
  editingPlatform: string | null;
  setEditingCell: SalaryTableProps['setEditingCell'];
  updateRow: SalaryTableProps['updateRow'];
  updatePlatformOrders: SalaryTableProps['updatePlatformOrders'];
  approveRow: SalaryTableProps['approveRow'];
  unapproveRow: SalaryTableProps['unapproveRow'];
  pendingRowOperations: SalaryTableProps['pendingRowOperations'];
  approveAllPending: SalaryTableProps['approveAllPending'];
  markAsPaid: SalaryTableProps['markAsPaid'];
  setPayslipRow: SalaryTableProps['setPayslipRow'];
  telegramDeliveryStatusByEmployee: SalaryTableProps['telegramDeliveryStatusByEmployee'];
  persistEmployeePaymentMethod: SalaryTableProps['persistEmployeePaymentMethod'];
  employeeFieldSaving: SalaryTableProps['employeeFieldSaving'];
  openEmployeeDetail: SalaryTableProps['openEmployeeDetail'];
  canApprove: boolean;
  canPay: boolean;
  isRTL: boolean;
  visibleColumnIds: ReadonlySet<string>;
  stickyOffsets: ReturnType<typeof getSalaryStickyOffsets>;
}) {
  const tl = useTl();
  const canEditManualBaseSalary = !Object.values(r.platformMetrics || {}).some((metric) => hasPlatformActivity(metric));
  const needsApproval = r.status === 'pending' || !!r.isDirty;
  const approvalBlockReason = getSalaryApprovalBlockReason(r);
  const pendingOperation = pendingRowOperations[r.id];
  const rowPending = pendingOperation !== undefined;
  const isVisible = (columnId: string) => visibleColumnIds.has(columnId);

  let cIdx = 0;

  return (
    <>
      {isVisible(SALARY_COLUMN_IDS.index) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} sticky text-center text-foreground font-mono`} style={{ ...fixedWidth(FROZEN_WIDTH.index), insetInlineStart: stickyOffsets.index, zIndex: 10, background: 'hsl(var(--card))' }}>{rowIdx + 1}</td>}
      {isVisible(SALARY_COLUMN_IDS.employeeName) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} sticky font-semibold`} style={{ ...fixedWidth(FROZEN_WIDTH.name), insetInlineStart: stickyOffsets.employeeName, zIndex: 10, background: 'hsl(var(--card))' }}>
        <div className="flex min-w-0 items-center gap-1.5">
          <Button variant="ghost" type="button" className="block min-w-0 flex-1 whitespace-nowrap text-primary hover:underline font-semibold text-start" title={r.employeeName} onClick={() => openEmployeeDetail(r)}>
            {shortEmployeeName(r.employeeName)}
          </Button>
          {approvalBlockReason && (
            <TooltipProvider delayDuration={120}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-destructive/20 text-destructive border border-destructive/40 cursor-help">
                    <AlertTriangle size={11} />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">{approvalBlockReason}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {r.isDirty && (
            <TooltipProvider delayDuration={120}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-warning/20 text-warning border border-warning/40 cursor-help">
                    <AlertTriangle size={11} />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">{tl('يحتاج إعادة الاعتماد')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {r.snapshotStale && !r.isDirty && (
            <TooltipProvider delayDuration={120}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-destructive/20 text-destructive border border-destructive/40 cursor-help">
                    <AlertTriangle size={11} />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">{tl('بيانات الطلبات تغيّرت منذ الاعتماد — أعد الاعتماد لتحديث الأرقام')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </td>}
      {isVisible(SALARY_COLUMN_IDS.jobTitle) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} truncate`} title={r.jobTitle} style={{ ...fixedWidth(FROZEN_WIDTH.jobTitle), position: 'sticky', insetInlineStart: stickyOffsets.jobTitle, zIndex: 10, background: 'hsl(var(--card))' }}>{getSalaryJobTitleDisplay(r.jobTitle, isRTL)}</td>}
      {isVisible(SALARY_COLUMN_IDS.nationalId) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} border-e border-border/40 font-mono`} style={{ ...fixedWidth(FROZEN_WIDTH.nationalId), position: 'sticky', insetInlineStart: stickyOffsets.nationalId, zIndex: 10, background: 'hsl(var(--card))' }}>{r.nationalId}</td>}
      {isVisible(SALARY_COLUMN_IDS.platformIncome) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td text-center border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset" title={isRTL ? 'محسوبة من سجلات الحضور والانصراف لهذا الشهر' : 'Calculated from this month attendance records'}>
        <EditableCell value={r.platformIncome} onChange={v => updateRow(r.id, { platformIncome: v })} className="text-foreground" />
      </td>}
      {isVisible(SALARY_COLUMN_IDS.workDays) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td text-center border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
        {r.workDays > 0 ? <span className="font-semibold text-foreground">{r.workDays}</span> : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.fuelCost) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td text-center border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
        {r.fuelCost > 0 ? <span className="font-semibold text-foreground">{r.fuelCost.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.kilometers) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td text-center border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
        {r.kilometers > 0 ? <span className="font-semibold text-foreground">{r.kilometers.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {platforms.map(p => {
        const pc = platformColors[p];
        const salary = r.platformSalaries[p] || 0;
        const scheme = empPlatformScheme?.[r.employeeId]?.[p];
        return (
          <PlatformOrderCell
            key={`${p}-col`}
            rowId={r.id}
            platformName={p}
            tdClass={tdClass}
            pc={pc}
            metric={r.platformMetrics[p]}
            salary={salary}
            scheme={scheme}
            editingCell={editingPlatform === null ? null : { rowId: r.id, platform: editingPlatform }}
            setEditingCell={setEditingCell}
            updatePlatformOrders={updatePlatformOrders}
            rowIdx={rowIdx}
            colIdx={cIdx++}
          />
        );
      })}
      {isVisible(SALARY_COLUMN_IDS.totalPlatformOrders) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} text-center font-bold text-foreground border-e border-border/20 bg-primary/[0.04]`}>
        {(() => {
          const totalOrders = Object.values(r.platformOrders).reduce((s, v) => s + v, 0);
          const totalSalary = Object.values(r.platformSalaries).reduce((s, v) => s + v, 0);
          return totalOrders > 0 || totalSalary > 0
            ? <OrderDetailsModal row={r} empPlatformScheme={empPlatformScheme} />
            : <span className="text-muted-foreground/30">—</span>;
        })()}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.platformSalaries) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} font-bold text-foreground border-e border-border/20 bg-primary/[0.06]`}>
        {canEditManualBaseSalary
          ? <EditableCell value={Number(r.engineBaseSalary || 0)} onChange={(value) => updateRow(r.id, { engineBaseSalary: value })} className="text-foreground" />
          : c.totalPlatformSalary.toLocaleString('en-US')}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.incentives) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('addition').cellClass} border-e border-border/40`}><EditableCell value={r.incentives} onChange={v => updateRow(r.id, { incentives: v })} className="text-foreground" /></td>}
      {isVisible(SALARY_COLUMN_IDS.sickAllowance) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('allowance').cellClass}`}><EditableCell value={r.sickAllowance} onChange={v => updateRow(r.id, { sickAllowance: v })} className="text-foreground" /></td>}
      {allCustomCols.filter(col => isCustomColumnAddition(col.columnType)).map(col => (
        <CustomPayrollCell key={col.fullKey} row={r} fullKey={col.fullKey} columnType={col.columnType} tdClass={tdClass} updateRow={updateRow} rowIdx={rowIdx} colIdx={cIdx++} />
      ))}
      {isVisible(SALARY_COLUMN_IDS.totalWithSalary) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('addition').cellClass} font-bold text-foreground border-e border-border/40`}>{c.totalWithSalary.toLocaleString('en-US')}</td>}
      {isVisible(SALARY_COLUMN_IDS.advanceDeduction) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('deduction').cellClass} border-e border-border/40`}>
        <EditableCell value={r.advanceDeduction} onChange={v => updateRow(r.id, { advanceDeduction: v })} className="text-foreground" />
      </td>}
      {isVisible(SALARY_COLUMN_IDS.violationDeduction) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('deduction').cellClass}`}>{r.violations > 0 ? r.violations.toLocaleString('en-US') : <span className="text-muted-foreground/30">—</span>}</td>}
      {allCustomCols.filter(col => isCustomColumnDeduction(col.columnType)).map(col => (
        <CustomPayrollCell key={col.fullKey} row={r} fullKey={col.fullKey} columnType={col.columnType} tdClass={tdClass} updateRow={updateRow} rowIdx={rowIdx} colIdx={cIdx++} />
      ))}
      {isVisible(SALARY_COLUMN_IDS.totalDeductions) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} ${getPayrollColumnTone('deduction').cellClass} font-bold text-foreground border-e border-border/20`}>
        {c.totalDeductions > 0 ? c.totalDeductions.toLocaleString('en-US') : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.netSalary) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} font-semibold text-foreground text-base`}>{c.netSalary.toLocaleString('en-US')}</td>}
      {isVisible(SALARY_COLUMN_IDS.transfer) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={tdClass}>
        <EditableCell value={r.transfer} onChange={v => updateRow(r.id, { transfer: Math.max(0, Math.min(v, Math.max(0, c.netSalary))) })} />
      </td>}
      {isVisible(SALARY_COLUMN_IDS.remaining) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} border-e border-border/20`}>{c.remaining.toLocaleString('en-US')}</td>}
      {isVisible(SALARY_COLUMN_IDS.paymentMethod) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} border-e border-border/40 text-center align-middle`}>
        <SalaryPaymentMethodCell
          method={r.paymentMethod}
          eligibility={r.paymentEligibility}
          saving={employeeFieldSaving === `${r.employeeId}:payment` || rowPending || approveAllPending}
          isRTL={isRTL}
          onChange={(method) => persistEmployeePaymentMethod(r, method)}
        />
      </td>}
      {isVisible(SALARY_COLUMN_IDS.actions) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} border-e border-border`}>
        <div className="flex items-center justify-center gap-1.5">
          <SalarySlipTelegramStatusBadge status={telegramDeliveryStatusByEmployee[r.employeeId]} />
          {needsApproval && canApprove && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-success border-success/40 hover:bg-success/10" onClick={() => approveRow(r.id)} disabled={rowPending || approveAllPending || !!approvalBlockReason}>
              {pendingOperation === 'approving' ? <Loader2 size={11} className="animate-spin" /> : <><CheckCircle size={11} />{' '}{tl('اعتماد')}</>}
            </Button>
          )}
          {r.status === 'approved' && !r.isDirty && canPay && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-primary border-primary/40 hover:bg-primary/10" onClick={() => { markAsPaid(r); }} disabled={rowPending || approveAllPending || !!approvalBlockReason}>
              {pendingOperation === 'paying' ? <Loader2 size={11} className="animate-spin" /> : <><BadgeCheck size={12} aria-hidden />{' '}{tl('تم الصرف')}</>}
            </Button>
          )}
          {r.status === 'approved' && !r.isDirty && canApprove && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-warning border-warning/40 hover:bg-warning/10 px-2" onClick={() => unapproveRow(r.id)} disabled={rowPending || approveAllPending} title={tl('إلغاء الاعتماد')}>
              {pendingOperation === 'unapproving' ? <Loader2 size={11} className="animate-spin" /> : <><Undo size={11} />{' '}{tl('إلغاء الاعتماد')}</>}
            </Button>
          )}
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setPayslipRow(r)}>
            <Printer size={11} />{' '}{tl('كشف')}
          </Button>
        </div>
      </td>}
    </>
  );
});
