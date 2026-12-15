import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DailyRow, Employee } from '@modules/fuel/types/fuel.types';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { formatFuelNumber } from '@modules/fuel/lib/fuelCalculations';
import { groupDailyByEmployeeDay, readMetric } from '@modules/fuel/lib/fuelAggregation';
import { daysInMonth } from '@shared/lib/businessMonth';

type Metric = 'km' | 'fuel';

type Props = Readonly<{
  metric: Metric;
  employees: Employee[];
  dailyRows: DailyRow[];
  year: number;
  month: number;
  search: string;
  canEdit: boolean;
  onSaveCell: (employeeId: string, date: string, metric: Metric, value: number) => Promise<void>;
}>;

function EditableCell({
  value,
  label,
  disabled,
  onSave,
}: Readonly<{ value: number; label: string; disabled: boolean; onSave: (v: number) => Promise<void> }>) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value || ''));
  const [saving, setSaving] = useState(false);

  if (!editing) {
    return (
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        disabled={disabled}
        className="h-full min-h-7 w-full rounded px-1 text-center font-mono font-normal hover:bg-primary/5 disabled:cursor-default"
        onClick={() => { setDraft(String(value || '')); setEditing(true); }}
      >
        {value > 0 ? <span className="font-medium">{formatFuelNumber(value)}</span> : <span className="text-muted-foreground/30">·</span>}
      </Button>
    );
  }

  const commit = async () => {
    const parsed = Number.parseFloat(draft);
    setSaving(true);
    try {
      await onSave(Number.isNaN(parsed) || parsed < 0 ? 0 : parsed);
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  return (
    <Input
      autoFocus // skipcq: JS-0757
      type="number"
      min={0}
      step="0.01"
      aria-label={label}
      className="h-7 w-full min-w-[50px] border-primary/40 bg-background py-0.5 text-center font-mono text-xs"
      value={draft}
      disabled={saving}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setEditing(false);
      }}
    />
  );
}

/** Single-metric (fuel-only or km-only) editable monthly spreadsheet, per employee/day. */
export function FuelMetricTable({ metric, employees, dailyRows, year, month, search, canEdit, onSaveCell }: Props) {
  const { t } = useTranslation();
  const unit = metric === 'km' ? t('kmShort') : t('currencySar');

  const days = useMemo(
    () => Array.from({ length: daysInMonth(`${year}-${String(month).padStart(2, '0')}`) }, (_, i) => i + 1),
    [year, month],
  );
  const byEmpDay = useMemo(() => groupDailyByEmployeeDay(dailyRows), [dailyRows]);

  const sorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = q ? employees.filter((e) => e.name.toLowerCase().includes(q)) : employees;
    return [...rows].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [employees, search]);

  /** إجماليات الصفوف والأعمدة مرة واحدة لكل تغيّر بيانات، لا داخل الـ JSX عند كل رسم. */
  const { rowTotals, dayTotals, grandTotal } = useMemo(() => {
    const rows = new Map<string, number>();
    const columns = new Map<number, number>(days.map((d) => [d, 0]));
    let total = 0;

    sorted.forEach((emp) => {
      let rowTotal = 0;
      days.forEach((d) => {
        const value = readMetric(byEmpDay, emp.id, d, metric);
        rowTotal += value;
        columns.set(d, (columns.get(d) ?? 0) + value);
      });
      rows.set(emp.id, rowTotal);
      total += rowTotal;
    });

    return { rowTotals: rows, dayTotals: columns, grandTotal: total };
  }, [sorted, days, byEmpDay, metric]);

  if (sorted.length === 0) {
    return <div className="text-center py-16 text-muted-foreground text-sm">{t('fuelNoRidersToShow')}</div>;
  }

  return (
    <div className="overflow-x-auto relative scrollbar-thin pb-4">
      <table className="dense-grid-table w-full" style={{ minWidth: `${days.length * 50 + 220}px` }}>
        <thead className="sticky top-0 z-30">
          <tr className="bg-muted border-b-2 border-border/60">
            <th className="ta-th text-start font-medium sticky start-0 bg-muted z-30 min-w-[150px] border-e-2 border-border/50">
              {t('rider')}
            </th>
            {days.map((d) => (
              <th key={d} className="ta-th px-1 py-1.5 font-medium text-center border-e border-border/20 min-w-[45px]">
                {d}
              </th>
            ))}
            <th className="ta-th px-1 py-1.5 font-bold text-center bg-primary/5 min-w-[60px] text-primary">
              {t('totalWithUnit', { unit })}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/30">
          {sorted.map((emp, idx) => {
            const striped = idx % 2 === 1;
            return (
              <tr key={emp.id} className={`hover:bg-muted/30 transition-colors ${striped ? 'bg-muted/10' : ''}`}>
                <td className="ta-td font-semibold sticky start-0 border-e-2 border-border/50 z-10 whitespace-nowrap bg-card">
                  {emp.name}
                </td>
                {days.map((d) => {
                  const value = readMetric(byEmpDay, emp.id, d, metric);
                  const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                  return (
                    <td key={d} className="ta-td text-center border-e border-border/20 p-0.5">
                      <EditableCell
                        value={value}
                        label={t('fuelCellLabel', { name: emp.name, day: d, unit })}
                        disabled={!canEdit}
                        onSave={(v) => onSaveCell(emp.id, date, metric, v)}
                      />
                    </td>
                  );
                })}
                <td className="ta-td text-center font-mono font-bold bg-primary/5 text-primary">
                  {formatFuelNumber(rowTotals.get(emp.id) ?? 0)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="sticky bottom-0 z-30 font-bold">
          <tr className="bg-primary/10 border-t-2 border-primary/40 text-primary shadow-card">
            <td className="ta-td text-start font-bold sticky start-0 bg-primary/15 backdrop-blur-md z-30 border-e-2 border-primary/50 whitespace-nowrap">
              {t('grandTotal')}
            </td>
            {days.map((d) => {
              const daySum = dayTotals.get(d) ?? 0;
              return (
                <td key={`tot-${d}`} className="ta-td text-center border-e border-primary/20 font-mono font-bold bg-primary/10">
                  {daySum > 0 ? formatFuelNumber(daySum) : <span className="text-muted-foreground/40">·</span>}
                </td>
              );
            })}
            <td className="ta-td text-center font-mono font-semibold bg-primary/20 text-primary">
              {formatFuelNumber(grandTotal)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
