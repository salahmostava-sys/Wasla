import { useMemo } from 'react';
import type { TFunction } from 'i18next';
import {
  calcLeaveDays,
  calcDetailedTenure,
  checkLeaveEligibility,
  checkFlightTicketEligibility,
  type LeavePolicy,
} from '../lib/leaveCalculations';
import type { LeaveBalance, LeaveTypeRow, PublicHolidayRow } from '../types/leave.types';

type RequestCalculationInput = Readonly<{
  requestDataReady: boolean;
  startDate: string;
  endDate: string;
  activePolicy: LeavePolicy;
  holidays: PublicHolidayRow[] | undefined;
  balances: LeaveBalance[];
  employeeId: string;
  selectedType: LeaveTypeRow | undefined;
  leaveTypeId: string;
  busy: boolean;
  t: TFunction;
}>;

export function useLeaveRequestCalculation({
  requestDataReady,
  startDate,
  endDate,
  activePolicy,
  holidays,
  balances,
  employeeId,
  selectedType,
  leaveTypeId,
  busy,
  t,
}: RequestCalculationInput) {
  const breakdown = useMemo(() => {
    if (!leavePeriodReady(requestDataReady, startDate, endDate, activePolicy)) return null;
    return calcLeaveDays(startDate, endDate, holidays ?? [], activePolicy);
  }, [startDate, endDate, holidays, activePolicy, requestDataReady]);

  const balance = balances.find((row) => row.employee_id === employeeId);
  const { affectsBalance, deducted, remainingAfter } = requestBalancePreview(
    balance,
    selectedType,
    breakdown,
  );
  const asOfIso = startDate || undefined;

  // Tenure & Eligibility Evaluation
  const employeeJoinDate = leaveJoinDate(balance);
  const tenure = useMemo(
    () => calcDetailedTenure(employeeJoinDate, asOfIso, t),
    [employeeJoinDate, asOfIso, t],
  );

  const eligibility = useMemo(
    () =>
      checkLeaveEligibility({
        translate: t,
        joinDateIso: employeeJoinDate,
        availableDays: leaveBalanceAmount(balance, 'available_days'),
        usedDays: leaveBalanceAmount(balance, 'used_days'),
        encashedDays: leaveBalanceAmount(balance, 'encashed_days'),
        requestedDays: deducted,
        asOfIso: asOfIso,
        policy: activePolicy,
      }),
    [employeeJoinDate, balance, deducted, asOfIso, activePolicy, t],
  );

  const ticketEligibility = useMemo(
    () =>
      checkFlightTicketEligibility({
        translate: t,
        joinDateIso: employeeJoinDate,
        lastTicketDateIso: balance?.last_ticket_date,
        asOfIso: asOfIso,
        cycleYears: activePolicy.flight_ticket_cycle_years,
      }),
    [employeeJoinDate, balance, asOfIso, activePolicy, t],
  );

  const canSubmit = canSubmitLeaveRequest(
    requestDataReady,
    [employeeId, leaveTypeId, startDate, endDate],
    startDate,
    endDate,
    breakdown,
    busy,
  );

  return {
    breakdown,
    balance,
    affectsBalance,
    remainingAfter,
    employeeJoinDate,
    tenure,
    eligibility,
    ticketEligibility,
    canSubmit,
  };
}

function hasRequiredLeaveValues(...values: string[]): boolean {
  return values.every(Boolean);
}

function leavePeriodReady(
  ready: boolean,
  start: string,
  end: string,
  policy: LeavePolicy,
): boolean {
  if (!ready || !policy) return false;
  return Boolean(start && end && end >= start);
}

function deductedLeaveDays(breakdown: ReturnType<typeof calcLeaveDays> | null): number {
  return breakdown?.deductedDays ?? 0;
}

function leaveBalanceAmount(
  balance: LeaveBalance | undefined,
  key: 'available_days' | 'used_days' | 'encashed_days',
): number {
  return balance?.[key] ?? 0;
}

function leaveJoinDate(balance: LeaveBalance | undefined): string | null {
  return balance?.join_date ?? null;
}

function requestBalancePreview(
  balance: LeaveBalance | undefined,
  selectedType: LeaveTypeRow | undefined,
  breakdown: ReturnType<typeof calcLeaveDays> | null,
) {
  const affectsBalance = selectedType?.affects_balance ?? false;
  const deducted = affectsBalance ? deductedLeaveDays(breakdown) : 0;
  const remainingAfter = balance ? balance.available_days - deducted : null;
  return { affectsBalance, deducted, remainingAfter };
}

function canSubmitLeaveRequest(
  ready: boolean,
  requiredValues: string[],
  startDate: string,
  endDate: string,
  breakdown: ReturnType<typeof calcLeaveDays> | null,
  busy: boolean,
): boolean {
  return (
    ready &&
    hasRequiredLeaveValues(...requiredValues) &&
    endDate >= startDate &&
    deductedLeaveDays(breakdown) > 0 &&
    !busy
  );
}
