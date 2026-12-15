import { formatCurrency } from '@shared/lib/formatters';
import { isCustomColumnAddition } from '@shared/lib/customColumns';

import { useState, useRef, useEffect, type KeyboardEvent, type ReactNode } from 'react';
import { getOrdersCellBackground } from '@modules/salaries/lib/salaryConstants';
import { getPlatformActivitySummary, getPrimaryPlatformActivityCount } from '@modules/salaries/lib/salaryUtils';
import type { PlatformSalaryMetric, SalaryRow, SchemeData } from '@modules/salaries/types/salary.types';
import { getTierSalaryExplanationLines } from '@services/salaryService';
import { Input } from '@shared/components/ui/input';
import { useTranslation } from 'react-i18next';
import { getPayrollColumnTone, type PayrollColumnType } from './salaryTableLayout';
import { tl, useTl } from '@app/i18n/literals';
import { Button } from '@shared/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { useLanguage } from '@app/providers/LanguageContext';

export const EditableCell = ({
  value, onChange, className = '', min = 0, accentColor,
}: {
  value: number; onChange: (v: number) => void;
  className?: string; min?: number; accentColor?: string;
}) => {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [local, setLocal] = useState(String(value));

  const commit = () => {
    const n = Number.parseFloat(local);
    const next = Number.isNaN(n) ? 0 : Math.max(min, n);
    // FIX I7: skip onChange if value didn't change — avoids unnecessary re-renders
    if (next !== value) onChange(next);
    setEditing(false);
  };

  if (editing) {
    return (
      <Input
        autoFocus // skipcq: JS-0757
        type="number"
        value={local}
        onChange={e => setLocal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') setEditing(false);
        }}
        style={{ borderColor: accentColor }}
        className={`h-7 w-16 box-border text-center border rounded px-1 text-xs font-medium bg-transparent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${className}`}
      />
    );
  }
  return (
    <span
      role="button"
      tabIndex={0}
      onDoubleClick={() => { setLocal(String(value)); setEditing(true); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setLocal(String(value));
          setEditing(true);
        }
      }}
      style={accentColor && value > 0 ? { color: accentColor } : undefined}
      className={`inline-flex h-7 w-16 box-border items-center justify-center cursor-pointer hover:bg-primary/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded px-1 text-xs font-medium text-center ${className}`}
      title={t('salaryDoubleClickToEdit')}
    >
      {value === 0 ? <span className="text-muted-foreground/40">0</span> : value.toLocaleString('en-US')}
    </span>
  );
};

interface SalaryBreakdownProps {
  orders: number;
  scheme: SchemeData | null;
  salary: number;
  children: ReactNode;
}

const SalaryBreakdown = ({ orders, scheme, salary, children }: Readonly<SalaryBreakdownProps>) => {
  const tl = useTl();
  const { isRTL } = useLanguage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const dismiss = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [open]);

  if (!scheme || orders === 0) return <>{children}</>;
  const tiers = scheme.salary_scheme_tiers || [];
  const explanationLines = getTierSalaryExplanationLines(
    orders,
    tiers.map((t) => ({
      from_orders: t.from_orders,
      to_orders: t.to_orders,
      price_per_order: t.price_per_order,
      tier_order: t.tier_order,
      tier_type: t.tier_type,
      incremental_threshold: t.incremental_threshold,
      incremental_price: t.incremental_price,
    })),
    scheme.target_orders ?? null,
    scheme.target_bonus ?? null,
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="h-auto p-0" aria-label={tl('تفاصيل احتساب الراتب')}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); }}>
          {children}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-64 max-w-[calc(100vw-2rem)] p-3 text-xs text-start" dir={isRTL ? 'rtl' : 'ltr'}>
          <p className="font-bold text-foreground mb-2 border-b border-border/50 pb-1">{scheme.name}</p>
          <p className="text-muted-foreground mb-1">{tl('الطلبات:')}{' '}<span className="font-semibold text-foreground">{orders}</span></p>
          <div className="space-y-0.5 mb-2">
            {explanationLines.map((line) => (
              <p key={line} className="text-muted-foreground">{line}</p>
            ))}
          </div>
          <div className="border-t border-border/50 mt-2 pt-1 flex justify-between font-bold text-primary">
            <span>{tl('الإجمالي')}</span>
            <span>{formatCurrency(salary)}</span>
          </div>
      </PopoverContent>
    </Popover>
  );
};

export type PlatformOrderCellProps = {
  rowId: string;
  platformName: string;
  tdClass: string;
  pc?: { cellBg: string; focusBorder: string };
  metric?: PlatformSalaryMetric;
  salary: number;
  scheme: SchemeData | null | undefined;
  editingCell: { rowId: string; platform: string } | null;
  setEditingCell: (value: { rowId: string; platform: string } | null) => void;
  updatePlatformOrders: (id: string, platform: string, value: number) => void;
  rowIdx?: number;
  colIdx?: number;
};

/** Enter or Space on the cell itself, not on a control inside it, opens its editor. */
function opensCellEditor(event: KeyboardEvent<HTMLElement>, canEdit: boolean) {
  return canEdit && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ');
}

function platformOrdersSalaryMeta(
  salary: number,
  primaryCount: number,
  noScheme: boolean,
): ReactNode | null {
  if (salary <= 0 && primaryCount <= 0) return null;
  if (noScheme) {
    return (
      <span
        className="text-xs text-warning/90 font-medium"
        title={tl('بدون سكيمة رواتب لهذه المنصة — راجع شريط التنبيه أعلى الصفحة')}
      >
        —
      </span>
    );
  }
  return (
    <span className="text-xs text-foreground font-medium">
      {formatCurrency(salary)}
    </span>
  );
}

export const PlatformOrderCell = ({
  rowId,
  platformName,
  tdClass,
  pc,
  metric,
  salary,
  scheme,
  editingCell,
  setEditingCell,
  updatePlatformOrders,
  rowIdx,
  colIdx,
}: Readonly<PlatformOrderCellProps>) => {
  const tl = useTl();
  const primaryCount = getPrimaryPlatformActivityCount(metric);
  const ordersForScheme = metric?.ordersCount || 0;
  const target = scheme?.target_orders;
  const hitTarget = target && ordersForScheme >= target;
  const rowBg = getOrdersCellBackground(primaryCount, !!hitTarget, pc?.cellBg);
  const noScheme = ordersForScheme > 0 && scheme === null && metric?.workType === 'orders';
  const isEditing = editingCell?.rowId === rowId && editingCell?.platform === platformName;
  const isEditable = metric?.workType !== 'shift' && metric?.workType !== 'hybrid';
  const activitySummary = getPlatformActivitySummary(metric);
  const orders = primaryCount;

  // FIX B4: store input value in a ref updated on every onChange.
  // onBlur reads from the ref — not from e.target.value — which can be stale
  // on some browsers when blur is triggered by Tab/Shift+Tab before the input
  // has fully committed its value to the DOM.
  const inputValueRef = useRef<number>(ordersForScheme);

  const handleBlur = () => {
    updatePlatformOrders(rowId, platformName, inputValueRef.current);
    setEditingCell(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    if (e.key === 'Escape') {
      // Revert ref to original value on Escape so blur doesn't commit
      inputValueRef.current = ordersForScheme;
      setEditingCell(null);
    }
  };

  const salaryMeta = platformOrdersSalaryMeta(salary, primaryCount, noScheme);

  // FIX P3: removed key from td — keys belong on the element in the .map() call,
  // not inside the component itself. The caller (SalaryRowCells) sets the key.
  return (
    <td
      data-row={rowIdx}
      data-col={colIdx}
      tabIndex={0}
      className={`${tdClass} text-center border-e border-border/20`}
      style={{ background: noScheme ? 'rgba(234,179,8,0.1)' : rowBg }}
      title={activitySummary === '—' ? undefined : activitySummary}
      onDoubleClick={() => {
        if (isEditable) setEditingCell({ rowId, platform: platformName });
      }}
      onKeyDown={(event) => {
        if (!opensCellEditor(event, isEditable && !isEditing)) return;
        event.preventDefault();
        event.stopPropagation();
        setEditingCell({ rowId, platform: platformName });
      }}
    >
      {isEditing && isEditable ? (
        <Input
          autoFocus // skipcq: JS-0757
          type="number"
          aria-label={tl('طلبات المنصة {{name}}', { name: platformName })}
          defaultValue={ordersForScheme}
          className="h-7 w-20 box-border text-center border rounded px-1 text-xs font-medium bg-transparent"
          style={{ borderColor: pc?.focusBorder }}
          onFocus={() => { inputValueRef.current = ordersForScheme; }}
          onChange={e => { inputValueRef.current = Number(e.target.value); }}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
        />
      ) : (
        <SalaryBreakdown orders={ordersForScheme} scheme={scheme || null} salary={salary}>
          <div className="flex h-7 w-20 box-border flex-col items-center justify-center leading-none">
            <span
              className={`font-semibold text-xs ${
                primaryCount === 0 && salary === 0 ? 'text-muted-foreground/30' : 'text-foreground'
              }`}
              title={isEditable ? tl('نقر مزدوج للتعديل') : undefined}
            >
              {orders === 0 ? '—' : orders}
            </span>
            {salaryMeta}
          </div>
        </SalaryBreakdown>
      )}
    </td>
  );
};

export const CustomPayrollCell = ({
  row,
  fullKey,
  columnType,
  tdClass,
  updateRow,
  rowIdx,
  colIdx,
}: {
  row: SalaryRow;
  fullKey: string;
  columnType: PayrollColumnType;
  tdClass: string;
  updateRow: (id: string, patch: Partial<SalaryRow>) => void;
  rowIdx?: number;
  colIdx?: number;
}) => {
  const tone = getPayrollColumnTone(columnType);
  const isAddition = isCustomColumnAddition(columnType);
  const values = isAddition ? row.customAdditions : row.customDeductions;
  return (
    <td
      data-row={rowIdx}
      data-col={colIdx}
      tabIndex={0}
      className={`${tdClass} ${tone.cellClass}`}
    >
      <EditableCell
        value={values?.[fullKey] || 0}
        onChange={(value) => updateRow(
          row.id,
          isAddition
            ? { customAdditions: { ...row.customAdditions, [fullKey]: value } }
            : { customDeductions: { ...row.customDeductions, [fullKey]: value } },
        )}
        className="text-foreground"
      />
    </td>
  );
};
