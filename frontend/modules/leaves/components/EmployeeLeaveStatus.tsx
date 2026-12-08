import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { Badge, type BadgeProps } from '@shared/components/ui/badge';
import { useAbsenceRequestsQuery } from '@modules/leaves/hooks/useLeaveAbsence';
import {
  daysLate,
  primaryAbsence,
  type AbsenceRequest,
  type AbsenceState,
} from '@shared/lib/leaveAbsence';

type LeaveStatus = { request: AbsenceRequest; state: AbsenceState } | null;

/** حالة إجازة مندوب واحد من نفس ذاكرة «الغياب والسفر» — لا استعلام إضافي. */
export function useEmployeeLeaveStatus(employeeId: string): {
  status: LeaveStatus;
  loading: boolean;
  today: string;
} {
  const { data, isLoading, today } = useAbsenceRequestsQuery(Boolean(employeeId));
  const status = useMemo(
    () => primaryAbsence((data ?? []).filter((request) => request.employee_id === employeeId), today),
    [data, employeeId, today],
  );
  return { status, loading: isLoading, today };
}

const STATE_VARIANT: Record<Exclude<AbsenceState, 'returned'>, BadgeProps['variant']> = {
  late: 'destructive',
  due_today: 'default',
  on_leave: 'secondary',
  upcoming: 'outline',
};

function statusLabel(request: AbsenceRequest, state: AbsenceState, today: string, t: TFunction): string {
  switch (state) {
    case 'late':
      return t('leaveLateBy', { count: daysLate(request, today) });
    case 'due_today':
      return t('leaveDueToday');
    case 'upcoming':
      return t('leaveStatusStartsOn', { date: request.start_date });
    default:
      return t('leaveStatusOnLeaveUntil', { date: request.end_date });
  }
}

/**
 * شارة حالة الإجازة لمندوب: في إجازة / متأخر / يعود اليوم / إجازة قادمة.
 * غير مركّبة بعد: تُضاف إلى ملف المندوب (EmployeeProfile) بعد دمج
 * `feat/soft-surface-redesign`، الذي يملك ذلك الملف الآن.
 */
export function EmployeeLeaveStatus({ employeeId }: Readonly<{ employeeId: string }>) {
  const { t } = useTranslation();
  const { status, today } = useEmployeeLeaveStatus(employeeId);
  if (!status || status.state === 'returned') return null;

  const label = statusLabel(status.request, status.state, today, t);
  const travel = status.request.is_travel ? ` · ${t('leaveStatusTravelSuffix')}` : '';
  return <Badge variant={STATE_VARIANT[status.state]}>{`${label}${travel}`}</Badge>;
}
