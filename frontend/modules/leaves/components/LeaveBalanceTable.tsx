import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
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
  t: TFunction,
  { onOpenLedger, policy, asOfIso, onSettle }: Pick<Props, 'onOpenLedger' | 'asOfIso' | 'onSettle'> & { policy: LeavePolicy },
): TableColumn<LeaveBalance>[] {
  return [
    {
      key: 'employee_name',
      title: t('leaveRepresentative'),
      render: (row) => (
        <div className="flex flex-col">
          <span className="font-semibold whitespace-nowrap text-foreground">{row.employee_name}</span>
          {row.is_terminated && row.settled_days !== 0 && (
            <span className="mt-0.5 w-fit rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
              {t('leaveTerminated')}
            </span>
          )}
          {row.join_date ? (
            <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 mt-0.5">
              <Calendar size={10} className="text-muted-foreground/70" />
               {t('leaveJoined')} {row.join_date}
            </span>
          ) : (
            <span className="text-[10px] text-muted-foreground/60">{t('leaveMissingJoinDate')}</span>
          )}
        </div>
      ),
    },
    {
      key: 'tenure',
      title: t('leaveTenure'),
      render: (row) => {
        const tenure = calcDetailedTenure(row.join_date, asOfIso, t);
        const annualDays = tenure.years >= policy.seniority_threshold_years
          ? policy.days_after_threshold
          : policy.days_before_threshold;

        return (
          <div className="flex flex-col">
            <span className="text-xs font-bold text-foreground whitespace-nowrap">
              {tenure.formatted}
            </span>
            <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
               {t('leaveArticle109')} {annualDays} {t('leaveDaysPerYear')} </span>
          </div>
        );
      },
    },
    {
      key: 'eligibility',
      title: t('leaveEligibility'),
      render: (row) => {
        const verdict = checkLeaveEligibility({
          translate: t,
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
                 {t('leaveLastLeave')} {row.last_leave_end_date}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'flight_ticket',
      title: t('leaveFlightTicket'),
      render: (row) => {
        const ticketInfo = checkFlightTicketEligibility({
          translate: t,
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
                 {t('leaveTicketIssuedDate')} {ticketInfo.lastTicketDate}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'opening_days',
      title: t('leaveOpening'),
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.opening_days)}</span>
      ),
    },
    {
      key: 'accrued_days',
      title: t('leaveAccrued'),
      numeric: true,
      render: (row) => <span className="font-mono text-xs">{formatDays(row.accrued_days)}</span>,
    },
    {
      key: 'carryover_days',
      title: t('leaveCarryover'),
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.carryover_days)}</span>
      ),
    },
    {
      key: 'used_days',
      title: t('leaveUsed'),
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{formatDays(row.used_days)}</span>
      ),
    },
    {
      key: 'pending_days',
      title: t('leaveReserved'),
      numeric: true,
      render: (row) => (
        <span className={`font-mono text-xs ${row.pending_days > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-muted-foreground'}`}>
          {formatDays(row.pending_days)}
        </span>
      ),
    },
    {
      key: 'available_days',
      title: t('leaveAvailableRequest'),
      numeric: true,
      render: (row) => (
        <span
          className={`font-mono text-xs font-black ${row.available_days <= 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}
        >
          {formatDays(row.available_days)} {t('leaveDayUnit')} </span>
      ),
    },
    {
      key: 'actions',
      title: t('leaveActions'),
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 sm:h-7 text-xs px-2.5"
            onClick={() => onOpenLedger(row)}
          >
            {t('leaveLedger')}
          </Button>
          {onSettle && row.settled_days !== 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 sm:h-7 text-xs px-2.5"
              onClick={() => onSettle(row)}
            >
              {t('leaveSettle')}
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
  const { t } = useTranslation();
  const activePolicy = policy ?? DEFAULT_POLICY;
  const columns = buildColumns(t, { onOpenLedger, policy: activePolicy, asOfIso, onSettle });

  return (
    <BaseTable
      ariaLabel={t('leaveBalancesAria')}
      data={balances}
      columns={columns}
      isLoading={loading}
      errorMessage={hasError ? t('leaveBalancesError') : undefined}
      onRetry={onRetry}
      emptyMessage={t('leaveBalancesEmpty')}
      rowKey={(row) => row.employee_id}
    />
  );
}
