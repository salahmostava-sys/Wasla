import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { logError } from '@shared/lib/logger';
import type { useLeaveRequestData } from '../hooks/useLeaveRequestData';
import { useTranslation } from 'react-i18next';
import { Calendar, CheckCircle2, AlertTriangle, Plane, TriangleAlert, Loader2 } from 'lucide-react';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import type {
  calcLeaveDays,
  calcDetailedTenure,
  checkLeaveEligibility,
  checkFlightTicketEligibility,
} from '../lib/leaveCalculations';
import type { LeaveBalance, LeaveTypeRow } from '../types/leave.types';

export function LeaveContractSummary({
  selectedEmployee,
  eligibility,
  tenure,
  employeeJoinDate,
  balance,
}: Readonly<{
  selectedEmployee: boolean;
  eligibility: ReturnType<typeof checkLeaveEligibility>;
  tenure: ReturnType<typeof calcDetailedTenure>;
  employeeJoinDate: string | null;
  balance: LeaveBalance | undefined;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {' '}
      {selectedEmployee && (
        <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2.5 shadow-sm text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
            <span className="font-bold text-foreground flex items-center gap-1.5">
              <Calendar size={13} className="text-primary" />
              {t('leaveContractEligibility')}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border font-mono ${eligibility.badgeClass}`}
            >
              {eligibility.isEligible ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
              {eligibility.statusLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="p-2 rounded-lg bg-muted/30 border border-border/30">
              <span className="text-muted-foreground block text-[10px]">
                {t('leaveCompanyTenure')}
              </span>
              <span className="font-bold text-foreground">{tenure.formatted}</span>
              {employeeJoinDate && (
                <span className="text-[10px] text-muted-foreground block mt-0.5 font-mono">
                  {t('leaveStartDateCaption')} {employeeJoinDate})
                </span>
              )}
            </div>

            <div className="p-2 rounded-lg bg-muted/30 border border-border/30">
              <span className="text-muted-foreground block text-[10px]">
                {t('leaveEntitlementCaption')}
              </span>
              <span className="font-bold text-foreground font-mono">
                {eligibility.annualEntitlementDays} {t('leaveAnnualDaysUnit')}{' '}
              </span>
              <span className="text-[10px] text-muted-foreground block mt-0.5 font-mono">
                ({eligibility.monthlyAccrualRate} {t('leaveMonthlyDaysUnit')}{' '}
              </span>
            </div>
          </div>

          <LeaveAvailableBalance balance={balance} />

          <p
            className={`text-[11px] p-2 rounded-lg border ${
              eligibility.isEligible
                ? 'bg-emerald-500/5 text-emerald-800 dark:text-emerald-300 border-emerald-500/20'
                : 'bg-rose-500/5 text-rose-800 dark:text-rose-300 border-rose-500/20'
            }`}
          >
            {eligibility.message}
          </p>
        </div>
      )}
    </>
  );
}

export function LeaveTicketFields({
  includesFlightTicket,
  setIncludesFlightTicket,
  ticketEligibility,
  flightTicketNotes,
  setFlightTicketNotes,
}: Readonly<{
  includesFlightTicket: boolean;
  setIncludesFlightTicket: (value: boolean) => void;
  ticketEligibility: ReturnType<typeof checkFlightTicketEligibility>;
  flightTicketNotes: string;
  setFlightTicketNotes: (value: string) => void;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {' '}
      <div className="rounded-xl border border-border/70 bg-card p-3 space-y-2">
        <div className="flex items-center justify-between">
          <Checkbox
            checked={includesFlightTicket}
            onCheckedChange={(checked) => setIncludesFlightTicket(Boolean(checked))}
            className="text-xs font-bold text-foreground"
          >
            <span className="flex items-center gap-1.5 ms-1">
              <Plane size={14} className="text-primary" />
              {t('leaveRequestTicket')}
            </span>
          </Checkbox>

          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border font-mono ${ticketEligibility.badgeClass}`}
          >
            {ticketEligibility.statusLabel}
          </span>
        </div>

        {includesFlightTicket && (
          <div className="space-y-1.5 pt-1 border-t border-border/30 mt-1">
            <p className="text-[11px] text-muted-foreground">{ticketEligibility.message}</p>
            <Input
              aria-label={t('leaveTicketNotes')}
              type="text"
              placeholder={t('leaveTicketNotesPlaceholder')}
              value={flightTicketNotes}
              onChange={(e) => setFlightTicketNotes(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
        )}
      </div>
    </>
  );
}

export function LeaveRequestBalanceSummary({
  breakdown,
  affectsBalance,
  selectedType,
  remainingAfter,
}: Readonly<{
  breakdown: ReturnType<typeof calcLeaveDays> | null;
  affectsBalance: boolean;
  selectedType: LeaveTypeRow | undefined;
  remainingAfter: number | null;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {' '}
      <LeavePeriodBreakdown
        breakdown={breakdown}
        affectsBalance={affectsBalance}
        selectedType={selectedType}
      />
      {/* الرصيد السالب مسموح عمداً (إجازة سلفاً) لكنه يُنبَّه عليه قبل الحفظ لا بعده. */}
      {remainingAfter !== null && remainingAfter < 0 && affectsBalance && (
        <p className="flex items-start gap-2 text-xs text-warning">
          <TriangleAlert size={14} className="shrink-0 mt-0.5" />
          <span>{t('leaveNegativeAfterApproval', { days: remainingAfter.toFixed(2) })}</span>
        </p>
      )}
    </>
  );
}

export function LeaveRequestDataStatus({
  requestDataError,
  requestDataLoading,
  requestQueries,
  onRetryContext,
}: Readonly<
  Pick<
    ReturnType<typeof useLeaveRequestData>,
    'requestDataError' | 'requestDataLoading' | 'requestQueries'
  > & { onRetryContext?: () => void }
>) {
  const { t } = useTranslation();
  return (
    <>
      {Boolean(requestDataError) && (
        <QueryErrorRetry
          error={requestDataError}
          title={t('leaveRequestDataError')}
          isFetching={requestDataLoading}
          onRetry={() => {
            onRetryContext?.();
            Promise.all(requestQueries.map((query) => query.refetch())).catch((error) =>
              logError('[Leaves] request data retry failed', error),
            );
          }}
        />
      )}
      {requestDataLoading && !requestDataError && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin" aria-hidden /> {t('loading')}
        </p>
      )}
    </>
  );
}

export function leaveTypeName(type: LeaveTypeRow, language: string): string {
  return language.startsWith('en') ? type.name_en || type.name_ar : type.name_ar;
}

function LeavePeriodBreakdown({
  breakdown,
  affectsBalance,
  selectedType,
}: Readonly<{
  breakdown: ReturnType<typeof calcLeaveDays> | null;
  affectsBalance: boolean;
  selectedType: LeaveTypeRow | undefined;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {' '}
      {breakdown && (
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t('leavePeriodDays')}</span>
            <span className="font-mono font-semibold">{breakdown.calendarDays}</span>
          </div>
          {breakdown.holidayExtensionDays > 0 && (
            <div className="flex justify-between text-success">
              <span>{t('leaveHolidayDays')}</span>
              <span className="font-mono font-semibold">−{breakdown.holidayExtensionDays}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-1 mt-1">
            <span className="font-medium">{t('leaveDeductedBalance')}</span>
            <span className="font-mono font-bold text-primary">
              {affectsBalance ? breakdown.deductedDays : 0}
            </span>
          </div>
          <LeaveNoBalanceDeductionNote
            affectsBalance={affectsBalance}
            selectedType={selectedType}
          />
        </div>
      )}
    </>
  );
}

function LeaveAvailableBalance({ balance }: Readonly<{ balance: LeaveBalance | undefined }>) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between text-[11px] pt-1">
      <span className="text-muted-foreground">{t('leaveAvailableNow')}</span>
      <span
        className={`font-black font-mono ${balance && balance.available_days > 0 ? 'text-emerald-600' : 'text-rose-600'}`}
      >
        {balance ? balance.available_days.toFixed(2) : '0.00'} {t('leaveDayUnit')}{' '}
      </span>
    </div>
  );
}

function LeaveNoBalanceDeductionNote({
  affectsBalance,
  selectedType,
}: Readonly<{ affectsBalance: boolean; selectedType: LeaveTypeRow | undefined }>) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {' '}
      {!affectsBalance && selectedType && (
        <p className="text-xs text-muted-foreground">
          {t('leaveNoBalanceDeduction', { type: leaveTypeName(selectedType, i18n.language) })}
        </p>
      )}
    </>
  );
}
