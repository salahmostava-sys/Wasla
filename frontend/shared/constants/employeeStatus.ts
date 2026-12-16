export const EMPLOYEE_STATUSES = ['active', 'inactive', 'ended'] as const;

export function isEmployeeStatus(value: unknown): value is typeof EMPLOYEE_STATUSES[number] {
  return EMPLOYEE_STATUSES.some(status => status === value);
}
