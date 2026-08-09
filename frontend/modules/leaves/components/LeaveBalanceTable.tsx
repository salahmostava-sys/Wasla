import { Button } from '@shared/components/ui/button';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  balances: LeaveBalance[];
  loading: boolean;
  hasError: boolean;
  onRetry: () => void;
  onOpenLedger: (row: LeaveBalance) => void;
  onSettle?: (row: LeaveBalance) => void;
}>;

function formatDays(days: number): string {
  return days.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * أعمدة الرصيد بمصطلحات جسر — الافتتاحي والمستحق والمرحّل والمستخدم ظاهرة كل
 * على حدة بدل رقم واحد مجمَّع. عرض المكوّنات هو ما يجعل الرقم النهائي قابلاً
 * للمراجعة: موظف يعترض على رصيده يحتاج أن يرى من أين جاء، لا أن يُقال له كم هو.
 */
function buildColumns(
  onOpenLedger: (row: LeaveBalance) => void,
  onSettle?: (row: LeaveBalance) => void,
): TableColumn<LeaveBalance>[] {
  return [
    {
      key: 'employee_name',
      title: 'المندوب',
      render: (row) => <span className="font-semibold whitespace-nowrap">{row.employee_name}</span>,
    },
    {
      key: 'opening_days',
      title: 'افتتاحي',
      numeric: true,
      render: (row) => <span className="font-mono">{formatDays(row.opening_days)}</span>,
    },
    {
      key: 'accrued_days',
      title: 'مستحق',
      numeric: true,
      render: (row) => <span className="font-mono">{formatDays(row.accrued_days)}</span>,
    },
    {
      key: 'carryover_days',
      title: 'مرحّل',
      numeric: true,
      render: (row) => <span className="font-mono">{formatDays(row.carryover_days)}</span>,
    },
    {
      key: 'used_days',
      title: 'مستخدم',
      numeric: true,
      render: (row) => (
        <span className="font-mono text-muted-foreground">{formatDays(row.used_days)}</span>
      ),
    },
    {
      key: 'pending_days',
      title: 'محجوز',
      numeric: true,
      render: (row) => (
        <span className={`font-mono ${row.pending_days > 0 ? 'text-warning font-semibold' : 'text-muted-foreground/50'}`}>
          {row.pending_days > 0 ? formatDays(row.pending_days) : '—'}
        </span>
      ),
    },
    {
      key: 'available_days',
      title: 'المتاح',
      numeric: true,
      render: (row) => (
        // الرصيد السالب يعني إجازة أُخذت سلفاً — يُبرز بالأحمر لأنه دَين على
        // الموظف تجري مقاصته في التصفية، لا مجرد صفر.
        <span
          className={`font-mono font-bold ${row.available_days < 0 ? 'text-destructive' : 'text-primary'}`}
        >
          {formatDays(row.available_days)}
        </span>
      ),
    },
    {
      key: 'actions',
      title: 'إجراءات',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => onOpenLedger(row)}
          >
            الحركات
          </Button>
          {onSettle && row.settled_days !== 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => onSettle(row)}
            >
              تصفية
            </Button>
          )}
        </div>
      ),
    },
  ];
}

export function LeaveBalanceTable({
  balances,
  loading,
  hasError,
  onRetry,
  onOpenLedger,
  onSettle,
}: Props) {
  return (
    <BaseTable
      ariaLabel="أرصدة إجازات المناديب"
      data={balances}
      columns={buildColumns(onOpenLedger, onSettle)}
      isLoading={loading}
      errorMessage={hasError ? 'تعذر تحميل أرصدة الإجازات' : undefined}
      onRetry={onRetry}
      emptyMessage="لا توجد أرصدة — شغّل الاستحقاق الشهري أو أدخل الأرصدة الافتتاحية"
      rowKey={(row) => row.employee_id}
    />
  );
}
