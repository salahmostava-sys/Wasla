/**
 * SalaryTable — Virtualized salary table.
 *
 * Uses @tanstack/react-virtual to render only visible rows (~15-20 at a time),
 * instead of all rows at once. This reduces DOM nodes from 1200+ to ~150-200.
 *
 * ── What stays the same ──────────────────────────────────────────────────────
 * - Sticky columns (رقم, اسم, مسمى, هوية) — implemented via CSS position:sticky
 * - Totals footer row — rendered outside the virtual list, always visible
 * - All cell editing, approve, mark-paid, payslip actions
 * - PDF/print export — reads from `filtered` array directly (not DOM)
 * - Sorting, filtering — unchanged (handled by parent)
 *
 * ── What changes ─────────────────────────────────────────────────────────────
 * - tbody uses a fixed total height with absolutely positioned rows
 * - Only rows within the scroll viewport are in the DOM
 * - Ctrl+F browser search won't find off-screen rows (acceptable trade-off)
 */
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { useMemo, useRef, memo, useCallback } from 'react';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Button } from '@shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { CheckCircle, Printer, AlertTriangle, Loader2, Undo, Inbox, Search, BadgeCheck } from 'lucide-react';
import type { CustomColumn } from '@shared/hooks/useAppColors';
import { SalaryTableHeader } from '@modules/salaries/components/SalaryTableHeader';
import { SalaryTableFooter } from '@modules/salaries/components/SalaryTableFooter';
import {
  fixedSalaryColumnWidth as fixedWidth,
  salaryTableCellClass as tdClass,
  salaryTableFrozenWidth as FROZEN_WIDTH,
  getPayrollColumnTone,
  type SalaryCustomColumn,
  type SalaryTableTotals,
} from '@modules/salaries/components/salaryTableLayout';
import {
  buildSalaryTableColumns,
  customSalaryColumnId,
  getSalaryStickyOffsets,
  platformSalaryColumnId,
  SALARY_COLUMN_IDS,
  type SalaryTableColumnDefinition,
} from '@modules/salaries/lib/salaryTableColumns';
import {
  EditableCell,
  PlatformOrderCell,
  CustomPayrollCell,
} from '@modules/salaries/components/SalaryTableCells';
import { OrderDetailsModal } from '@modules/salaries/components/OrderDetailsModal';
import { getSalaryJobTitleDisplay, shortEmployeeName } from '@modules/salaries/lib/salaryConstants';
import type { SalaryRow, SchemeData, SortDir } from '@modules/salaries/types/salary.types';
import { getSalaryRowActivityTotals, hasPlatformActivity } from '@modules/salaries/lib/salaryUtils';
import { getSalaryApprovalBlockReason } from '@modules/salaries/lib/salaryDomain';
import { Skeleton } from '@shared/components/ui/skeleton';
import type { SalarySlipPayrollDeliveryStatus } from '@services/telegramService';
import { SalarySlipTelegramStatusBadge } from './SalarySlipTelegramStatusBadge';
import { SalaryPaymentMethodCell } from './SalaryPaymentMethodCell';
import type { SalaryRowOperation } from '../hooks/useSalaryPersistence';
import { useTl } from '@app/i18n/literals';

// ── Style constants ───────────────────────────────────────────────────────────
/** Compact height of each row in pixels (40px) allowing 20-30 rows visible at once */
const ROW_HEIGHT = 40;

// ── Props ─────────────────────────────────────────────────────────────────────
interface SalaryTableProps {
  loadingData: boolean;
  rows: SalaryRow[];
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => { totalPlatformSalary: number; totalAdditions: number; totalWithSalary: number; totalDeductions: number; netSalary: number; remaining: number };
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
const SalaryRowCells = memo(function SalaryRowCells({
  r,
  rowIdx,
  c,
  platforms,
  platformColors,
  appCustomColumns: _appCustomColumns,
  allCustomCols,
  empPlatformScheme,
  editingCell,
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
  editingCell: SalaryTableProps['editingCell'];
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
      {isVisible(SALARY_COLUMN_IDS.platformIncome) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset" title={isRTL ? 'محسوبة من سجلات الحضور والانصراف لهذا الشهر' : 'Calculated from this month attendance records'}>
        <EditableCell value={r.platformIncome} onChange={v => updateRow(r.id, { platformIncome: v })} className="text-foreground" />
      </td>}
      {isVisible(SALARY_COLUMN_IDS.workDays) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
        {r.workDays > 0 ? <span className="font-semibold text-foreground">{r.workDays}</span> : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.fuelCost) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
        {r.fuelCost > 0 ? <span className="font-semibold text-foreground">{r.fuelCost.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/30">—</span>}
      </td>}
      {isVisible(SALARY_COLUMN_IDS.kilometers) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className="ta-td border border-border/40 bg-info/5 outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset">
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
            editingCell={editingCell}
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
      {isVisible(SALARY_COLUMN_IDS.netSalary) && <td data-row={rowIdx} data-col={cIdx++} tabIndex={0} className={`${tdClass} font-black text-foreground text-base ${c.netSalary < 0 ? 'text-destructive' : ''}`}>{c.netSalary.toLocaleString('en-US')}</td>}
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

function handleZoomShortcut(
  e: React.KeyboardEvent<HTMLTableElement>,
  zoomLevel: number | undefined,
  onZoomChange?: (zoom: number) => void
): boolean {
  if (!e.ctrlKey && !e.metaKey) return false;
  if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    onZoomChange?.(Math.max(65, (zoomLevel ?? 80) - 5));
    return true;
  }
  if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    onZoomChange?.(Math.min(125, (zoomLevel ?? 80) + 5));
    return true;
  }
  if (e.key === '0') {
    e.preventDefault();
    onZoomChange?.(80);
    return true;
  }
  return false;
}

function computeSalaryNavTarget({
  key,
  isInput,
  isRTL,
  currentRow,
  currentCol,
  totalRows,
}: {
  key: string;
  isInput: boolean;
  isRTL: boolean;
  currentRow: number;
  currentCol: number;
  totalRows: number;
}): { targetRow: number; targetCol: number } {
  if (key === 'ArrowUp') {
    return { targetRow: Math.max(0, currentRow - 1), targetCol: currentCol };
  }
  if (key === 'ArrowDown' || (isInput && key === 'Enter')) {
    return { targetRow: Math.min(totalRows - 1, currentRow + 1), targetCol: currentCol };
  }
  if (key === 'ArrowLeft') {
    return { targetRow: currentRow, targetCol: isRTL ? currentCol + 1 : currentCol - 1 };
  }
  if (key === 'ArrowRight') {
    return { targetRow: currentRow, targetCol: isRTL ? currentCol - 1 : currentCol + 1 };
  }
  return { targetRow: currentRow, targetCol: currentCol };
}

// ── Main component ────────────────────────────────────────────────────────────
export const SalaryTable = memo(function SalaryTable(props: Readonly<SalaryTableProps>) {
  const { t } = useTranslation();
  const {
    loadingData, rows, filtered, computeRow, platforms, platformColors,
    appCustomColumns, empPlatformScheme, sortField, sortDir, handleSort,
    updateRow, updatePlatformOrders, approveRow, unapproveRow, pendingRowOperations,
    approveAllPending, markAsPaid, editingCell, setEditingCell, setPayslipRow,
    telegramDeliveryStatusByEmployee,
    persistEmployeePaymentMethod, employeeFieldSaving,
    openEmployeeDetail,
    isRTL,
    columnDefinitions,
    visibleColumnIds: providedVisibleColumnIds,
    zoomLevel = 80,
    onZoomChange,
  } = props;

  // ── Scroll container ref — required by useVirtualizer ─────────────────────
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // ── Stable callbacks for SalaryRowCells.memo ─────────────────────────────
  // React.memo only skips re-renders when ALL props are reference-equal.
  //
  // FIX W5: handleSort MUST NOT be frozen — it closes over sortField/sortDir
  // state and needs a fresh reference on every render to see current state.
  // Freezing it caused sort clicks to operate on stale sortField/sortDir values.
  // handleSort is passed only to the header <th> elements, not to SalaryRowCells,
  // so it does NOT affect memo effectiveness.
  //
  // FIX W6: the original useCallback(fn, []) pattern froze callbacks at mount,
  // causing stale closures when rows/selectedMonth/user changed. Now we use a
  // ref-forwarding pattern: the ref always holds the latest function, while the
  // stable wrapper has a fixed identity for React.memo.
  const setEditingCellRef = useRef(setEditingCell); setEditingCellRef.current = setEditingCell;
  const setPayslipRowRef = useRef(setPayslipRow); setPayslipRowRef.current = setPayslipRow;
  const updateRowRef = useRef(updateRow); updateRowRef.current = updateRow;
  const updatePlatformOrdersRef = useRef(updatePlatformOrders); updatePlatformOrdersRef.current = updatePlatformOrders;
  const openEmployeeDetailRef = useRef(openEmployeeDetail); openEmployeeDetailRef.current = openEmployeeDetail;
  const persistPaymentRef = useRef(persistEmployeePaymentMethod); persistPaymentRef.current = persistEmployeePaymentMethod;
  const approveRowRef = useRef(approveRow); approveRowRef.current = approveRow;
  const unapproveRowRef = useRef(unapproveRow); unapproveRowRef.current = unapproveRow;
  const markAsPaidRef = useRef(markAsPaid); markAsPaidRef.current = markAsPaid;

  const stableSetEditingCell = useCallback((...args: Parameters<typeof setEditingCell>) => setEditingCellRef.current(...args), []);
  const stableSetPayslipRow = useCallback((...args: Parameters<typeof setPayslipRow>) => setPayslipRowRef.current(...args), []);
  const stableUpdateRow = useCallback((...args: Parameters<typeof updateRow>) => updateRowRef.current(...args), []);
  const stableUpdatePlatformOrders = useCallback((...args: Parameters<typeof updatePlatformOrders>) => updatePlatformOrdersRef.current(...args), []);
  const stableOpenEmployeeDetail = useCallback((...args: Parameters<typeof openEmployeeDetail>) => openEmployeeDetailRef.current(...args), []);
  const stablePersistPayment = useCallback((...args: Parameters<typeof persistEmployeePaymentMethod>) => persistPaymentRef.current(...args), []);
  const stableApproveRow = useCallback((...args: Parameters<typeof approveRow>) => approveRowRef.current(...args), []);
  const stableUnapproveRow = useCallback((...args: Parameters<typeof unapproveRow>) => unapproveRowRef.current(...args), []);
  const stableMarkAsPaid = useCallback((...args: Parameters<typeof markAsPaid>) => markAsPaidRef.current(...args), []);

  // ── Custom columns ────────────────────────────────────────────────────────
  const allCustomCols = useMemo(() => {
    const cols: SalaryCustomColumn[] = [];
    platforms.forEach(p => {
      (appCustomColumns[p] || []).forEach(col => {
        cols.push({
          appName: p,
          key: col.key,
          label: col.label,
          fullKey: `${p}___${col.key}`,
          columnType: col.column_type ?? 'deduction',
        });
      });
    });
    return cols;
  }, [platforms, appCustomColumns]);
  const effectiveColumnDefinitions = useMemo(
    () => columnDefinitions ?? buildSalaryTableColumns(platforms, appCustomColumns),
    [columnDefinitions, platforms, appCustomColumns],
  );
  const visibleColumnIds = useMemo(
    () => providedVisibleColumnIds ?? new Set(effectiveColumnDefinitions.map((column) => column.id)),
    [providedVisibleColumnIds, effectiveColumnDefinitions],
  );
  const visiblePlatforms = useMemo(
    () => platforms.filter((platform) => visibleColumnIds.has(platformSalaryColumnId(platform))),
    [platforms, visibleColumnIds],
  );
  const visibleCustomCols = useMemo(
    () => allCustomCols.filter((column) => visibleColumnIds.has(customSalaryColumnId(column.fullKey))),
    [allCustomCols, visibleColumnIds],
  );
  const stickyOffsets = useMemo(() => getSalaryStickyOffsets(visibleColumnIds), [visibleColumnIds]);

  // ── Precompute all row results once — shared between virtual rows and totals ──
  // Avoids calling computeRow twice per row (once in the map, once in reduce).
  const computedRows = useMemo(
    () => new Map(filtered.map((r) => [r.id, computeRow(r)])),
    [filtered, computeRow],
  );

  // ── Totals (computed from all filtered rows, not just visible ones) ────────
  const totals = useMemo(() => filtered.reduce<SalaryTableTotals>((acc, r) => {
    const c = computedRows.get(r.id);
    const activityTotals = getSalaryRowActivityTotals(r);
    platforms.forEach(p => {
      acc.platformOrders[p] = (acc.platformOrders[p] || 0) + (r.platformMetrics[p]?.ordersCount || 0);
      acc.platformShiftDays[p] = (acc.platformShiftDays[p] || 0) + (r.platformMetrics[p]?.shiftDays || 0);
      acc.platformSalariesTotals[p] = (acc.platformSalariesTotals[p] || 0) + (r.platformSalaries[p] || 0);
    });
    // Accumulate custom column deduction totals here — avoids per-column reduce in footer JSX
    Object.keys(r.customDeductions || {}).forEach(key => {
      acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customDeductions?.[key] || 0);
    });
    Object.keys(r.customAdditions || {}).forEach(key => {
      acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customAdditions?.[key] || 0);
    });
    acc.totalOrders += activityTotals.orders;
    acc.totalShiftDays += activityTotals.shiftDays;
    acc.platformSalaries += c?.totalPlatformSalary || 0;
    acc.platformIncome += r.platformIncome;
    acc.workDaysSum += r.workDays;
    acc.fuelCost += r.fuelCost;
    acc.kilometers += r.kilometers;
    acc.incentives += r.incentives;
    acc.sickAllowance += r.sickAllowance;
    acc.totalAdditions += c?.totalAdditions || 0;
    acc.totalWithSalary += c?.totalWithSalary || 0;
    acc.advance += r.advanceDeduction;
    acc.externalDed += r.externalDeduction;
    acc.violations += r.violations;
    acc.totalDed += c?.totalDeductions || 0;
    acc.net += c?.netSalary || 0;
    acc.transfer += r.transfer;
    acc.remaining += c?.remaining || 0;
    return acc;
  }, {
    platformOrders: {},
    platformShiftDays: {},
    platformSalariesTotals: {},
    customColTotals: {},
    totalOrders: 0, totalShiftDays: 0,
    platformSalaries: 0, platformIncome: 0, workDaysSum: 0, fuelCost: 0, kilometers: 0,
    incentives: 0, sickAllowance: 0,
    totalAdditions: 0, totalWithSalary: 0,
    advance: 0, externalDed: 0, violations: 0,
    totalDed: 0, net: 0, transfer: 0, remaining: 0,
  }), [filtered, computedRows, platforms]);

  // ── Virtual rows — only renders rows visible in the scroll container ───────
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,           // 5 rows above/below — enough for smooth scroll, less DOM work
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalVirtualHeight = rowVirtualizer.getTotalSize();

  // ── Arrow key navigation & Zoom shortcuts ────────────────────────────────
  const handleTableKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTableElement>) => {
      if (handleZoomShortcut(e, zoomLevel, onZoomChange)) return;

      const key = e.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) return;

      const activeEl = document.activeElement;
      const currentTd = activeEl?.closest('td[data-row]');
      if (!currentTd) return;

      const rowStr = currentTd.getAttribute('data-row');
      const colStr = currentTd.getAttribute('data-col');
      if (rowStr === null || colStr === null) return;

      const currentRow = parseInt(rowStr, 10);
      const currentCol = parseInt(colStr, 10);
      const isInput = activeEl instanceof HTMLInputElement;

      // In input, allow left/right arrows for normal text cursor navigation
      if (isInput && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        return;
      }

      if (key === 'Enter' && !isInput) {
        const editTrigger =
          currentTd.querySelector<HTMLElement>('[role="button"]') ||
          currentTd.querySelector<HTMLElement>('input') ||
          currentTd.querySelector<HTMLElement>('button');
        if (editTrigger) {
          editTrigger.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          editTrigger.focus();
        }
        return;
      }

      const { targetRow, targetCol } = computeSalaryNavTarget({
        key,
        isInput,
        isRTL,
        currentRow,
        currentCol,
        totalRows: filtered.length,
      });

      if (targetRow === currentRow && targetCol === currentCol) return;

      e.preventDefault();

      if (isInput) {
        activeEl.blur();
      }

      // If vertical navigation moves outside current viewport, scroll virtualizer
      if (targetRow !== currentRow) {
        rowVirtualizer.scrollToIndex(targetRow, { align: 'auto' });
      }

      requestAnimationFrame(() => {
        const targetTd = scrollContainerRef.current?.querySelector<HTMLElement>(
          `td[data-row="${targetRow}"][data-col="${targetCol}"]`
        );
        if (targetTd) {
          targetTd.focus();
        }
      });
    },
    [filtered.length, isRTL, onZoomChange, rowVirtualizer, zoomLevel]
  );

  // ── Empty / loading states ────────────────────────────────────────────────
  if (loadingData) {
    // Skeleton — shows column structure while loading so the page doesn't feel empty
    return (
      <div className="shadow-card bg-card overflow-hidden rounded-lg">
        <div className="flex items-center gap-3 px-6 py-4 border-b border-border/40">
          <Skeleton className="h-3 w-32 rounded bg-muted" />
          <Skeleton className="h-3 w-24 rounded bg-muted" />
          <Skeleton className="h-3 w-20 rounded bg-muted" />
        </div>
        <div className="divide-y divide-border/30">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-6 py-3">
              <Skeleton className="h-3 w-6 rounded bg-muted/60" />
              <Skeleton className="h-3 w-28 rounded bg-muted/60" />
              <Skeleton className="h-3 w-20 rounded bg-muted/50" />
              <Skeleton className="h-3 w-16 rounded bg-muted/50" />
              <Skeleton className="h-3 w-16 rounded bg-muted/40 flex-1" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // rows = local state that persists across month switches.
  // Use filtered.length (not rows.length) to detect truly empty data,
  // because rows may still hold the previous month's data while new month loads.
  if (!loadingData && filtered.length === 0) {
    const isEmpty = rows.length === 0;
    return (
      <div className="shadow-card bg-card h-48 flex flex-col items-center justify-center gap-2 text-muted-foreground rounded-lg">
        {isEmpty ? <Inbox size={28} className="opacity-60" aria-hidden /> : <Search size={28} className="opacity-60" aria-hidden />}
        <p className="text-sm">
          {t(isEmpty ? 'salaryNoActiveEmployees' : 'salaryNoMatchingRows')}
        </p>
      </div>
    );
  }

  const effectiveZoom = (zoomLevel ?? 80) / 100;

  return (
    <div
      className="salary-table-surface overflow-hidden border border-border bg-card shadow-card transition-shadow duration-150"
      style={{
        zoom: effectiveZoom,
      }}
    >
      {/* Scroll container — useVirtualizer reads its scrollTop */}
      {/* contain:layout paint — isolates repaints without breaking sticky positioning */}
      <div
        ref={scrollContainerRef}
        className="salary-table-scroll-container overflow-auto custom-scrollbar"
        style={{
          maxHeight: `calc((100vh - 130px) / ${effectiveZoom})`,
          minHeight: '520px',
          contain: 'layout paint',
        }}
      >
        <table
          className="salary-table border-collapse w-max min-w-max"
          data-custom-keyboard-nav="true"
          onKeyDown={handleTableKeyDown}
        >
          <SalaryTableHeader
            platforms={platforms}
            platformColors={platformColors}
            customColumns={allCustomCols}
            visibleColumnIds={visibleColumnIds}
            sortField={sortField}
            sortDir={sortDir}
            onSort={handleSort}
          />

          {/* ── Virtualized tbody ── */}
          {/* paddingTop/Bottom technique: rows stay in flow (no absolute positioning),
              so position:sticky on td cells continues to work correctly.
              We push spacer rows at the top and bottom to represent off-screen rows. */}
          <tbody>
            {/* Top spacer: represents rows above the visible window */}
            {virtualRows.length > 0 && virtualRows[0].start > 0 && (
              <tr style={{ height: virtualRows[0].start }} aria-hidden="true" tabIndex={-1}>
                <td colSpan={999} />
              </tr>
            )}
            {virtualRows.map((virtualRow) => {
              const r = filtered[virtualRow.index];
              const c = computedRows.get(r.id);
              if (!c) return null;

              return (
                <tr
                  key={r.id}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  className="border-b border-border hover:bg-muted/25 transition-colors"
                  style={{ height: `${ROW_HEIGHT}px` }}
                >
                  <SalaryRowCells
                    r={r}
                    rowIdx={virtualRow.index}
                    c={c}
                    platforms={visiblePlatforms}
                    platformColors={platformColors}
                    appCustomColumns={appCustomColumns}
                    allCustomCols={visibleCustomCols}
                    empPlatformScheme={empPlatformScheme}
                    editingCell={editingCell}
                    setEditingCell={stableSetEditingCell}
                    updateRow={stableUpdateRow}
                    updatePlatformOrders={stableUpdatePlatformOrders}
                    approveRow={stableApproveRow}
                    unapproveRow={stableUnapproveRow}
                    pendingRowOperations={pendingRowOperations}
                    approveAllPending={approveAllPending}
                    markAsPaid={stableMarkAsPaid}
                    setPayslipRow={stableSetPayslipRow}
                    telegramDeliveryStatusByEmployee={telegramDeliveryStatusByEmployee}
                    persistEmployeePaymentMethod={stablePersistPayment}
                    employeeFieldSaving={employeeFieldSaving}
                    openEmployeeDetail={stableOpenEmployeeDetail}
                    canApprove={props.canApprove}
                    canPay={props.canPay}
                    isRTL={isRTL}
                    visibleColumnIds={visibleColumnIds}
                    stickyOffsets={stickyOffsets}
                  />
                </tr>
              );
            })}
            {/* Bottom spacer: represents rows below the visible window */}
            {virtualRows.length > 0 && (() => {
              const lastRow = virtualRows[virtualRows.length - 1];
              const bottomPad = totalVirtualHeight - lastRow.end;
              return bottomPad > 0 ? (
                <tr style={{ height: bottomPad }} aria-hidden="true" tabIndex={-1}>
                  <td colSpan={999} />
                </tr>
              ) : null;
            })()}
          </tbody>

          <SalaryTableFooter totals={totals} rowCount={filtered.length} platforms={platforms} customColumns={allCustomCols} visibleColumnIds={visibleColumnIds} />
        </table>
      </div>
    </div>
  );
});
