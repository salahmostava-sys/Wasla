import { Calendar, CheckCircle2, AlertTriangle, Plane, Clock } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';
import {
  calcDetailedTenure,
  checkLeaveEligibility,
  checkFlightTicketEligibility,
  type LeavePolicy,
} from '@modules/leaves/lib/leaveCalculations';

const DEFAULT_POLICY: LeavePolicy = {
  days_before_threshold: 21,
  days_after_threshold: 30,
  seniority_threshold_years: 5,
  max_carryover_days: null,
  carryover_expiry_months: 12,
  count_weekly_rest: true,
  extend_on_holiday: true,
  flight_ticket_cycle_years: 2,
};

type Props = Readonly<{
  balances: LeaveBalance[];
  loading: boolean;
  hasError: boolean;
  onRetry: () => void;
  onOpenLedger: (row: LeaveBalance) => void;
  onSettle?: (row: LeaveBalance) => void;
  policy?: LeavePolicy | null;
  asOfIso?: string;
}>;

function formatDays(days: number): string {
  return days.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function buildColumns(
  onOpenLedger: (row: LeaveBalance) => void,
  policy: LeavePolicy,
  asOfIso?: string,
  onSettle?: (row: LeaveBalance) => void,
): TableColumn<LeaveBalance>[] {
  return [
    {
      key: 'employee_name',
      title: 'المندوب',
      render: (row) => (
        <div className="flex flex-col">
          <span className="font-semibold whitespace-nowrap text-foreground">{row.employee_name}</span>
          {row.is_terminated && row.settled_days !== 0 && (
            <span className="mt-0.5 w-fit rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
              منتهي الخدمة (بانتظار التصفية)
            </span>
          )}
          {row.join_date ? (
            <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 mt-0.5">
              <Calendar size={10} className="text-muted-foreground/70" />
              منضم: {row.join_date}
            </span>
          ) : (
            <span className="text-[10px] text-muted-foreground/60">تاريخ الانضمام غير مسجل</span>
          )}
        </div>
      ),
    },
    {
      key: 'tenure',
      title: 'مدة الخدمة (نظام العمل)',
      render: (row) => {
        const tenure = calcDetailedTenure(row.join_date, asOfIso);
        const annualDays = tenure.years >= policy.seniority_threshold_years
          ? policy.days_after_threshold
          : policy.days_before_threshold;

        return (
          <div className="flex flex-col">
            <span className="text-xs font-bold text-foreground whitespace-nowrap">
              {tenure.formattedArabic}
            </span>
            <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
              المادة 109: {annualDays} يوم/سنة
            </span>
          </div>
        );
      },
    },
    {
      key: 'eligibility',
      title: 'حالة الاستحقاق',
      render: (row) => {
        const verdict = checkLeaveEligibility({
          joinDateIso: row.join_date,
          availableDays: row.available_days,
          usedDays: row.used_days,
          encashedDays: row.encashed_days,
          asOfIso,
          policy,
        });

        return (
          <div className="flex flex-col gap-1">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border w-fit font-mono ${verdict.badgeClass}`}>
              {verdict.isEligible ? (
                <CheckCircle2 size={11} className="shrink-0" />
              ) : (
                <AlertTriangle size={11} className="shrink-0" />
              )}
              {verdict.statusLabel}
            </span>
            {row.last_leave_end_date && (
              <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
                <Clock size={10} />
                آخر إجازة: {row.last_leave_end_date}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'flight_ticket',
      title: 'تذكرة السفر',
      render: (row) => {
        const ticketInfo = checkFlightTicketEligibility({
          joinDateIso: row.join_date,
          lastTicketDateIso: row.last_ticket_date,
          asOfIso,
          cycleYears: policy.flight_ticket_cycle_years,
        });

        return (
          <div className="flex flex-col">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border w-fit font-mono ${ticketInfo.badgeClass}`}>
              <Plane size={11} className="shrink-0" />
              {ticketInfo.statusLabel}
            </span>
            {ticketInfo.lastTicketDate && (
              <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
                صُرفت: {ticketInfo.lastTicketDate}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'opening_days',
      title: 'افتتاحي',
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.opening_days)}</span>
      ),
    },
    {
      key: 'accrued_days',
      title: 'مستحق',
      numeric: true,
      render: (row) => <span className="font-mono text-xs">{formatDays(row.accrued_days)}</span>,
    },
    {
      key: 'carryover_days',
      title: 'مرحّل',
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.carryover_days)}</span>
      ),
    },
    {
      key: 'used_days',
      title: 'مستخدم',
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.used_days)}</span>
      ),
    },
    {
      key: 'pending_days',
      title: 'محجوز',
      numeric: true,
      render: (row) => (
        <span className={`font-mono text-xs ${row.pending_days > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-muted-foreground'}`}>
          {formatDays(row.pending_days)}
        </span>
      ),
    },
    {
      key: 'available_days',
      title: 'المتاح للطلب',
      numeric: true,
      render: (row) => (
        <span
          className={`font-mono text-xs font-black ${row.available_days <= 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}
        >
          {formatDays(row.available_days)} يوم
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
            className="h-7 text-xs px-2.5"
            onClick={() => onOpenLedger(row)}
          >
            الحركات
          </Button>
          {onSettle && row.settled_days !== 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs px-2.5"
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
  policy,
  asOfIso,
}: Props) {
  const activePolicy = policy ?? DEFAULT_POLICY;
  const columns = buildColumns(onOpenLedger, activePolicy, asOfIso, onSettle);

  return (
    <BaseTable
      ariaLabel="أرصدة إجازات المناديب"
      data={balances}
      columns={columns}
      isLoading={loading}
      errorMessage={hasError ? 'تعذر تحميل أرصدة الإجازات' : undefined}
      onRetry={onRetry}
      emptyMessage="لا توجد أرصدة — شغّل الاستحقاق الشهري أو أدخل الأرصدة الافتتاحية"
      rowKey={(row) => row.employee_id}
    />
  );
}
