export const leaveQueryKeys = {
  all: (uid: string) => ['leaves', uid] as const,
  requests: (uid: string) => ['leaves', uid, 'requests'] as const,
  ledger: (uid: string, employeeId: string) => ['leaves', uid, 'ledger', employeeId] as const,
  employeesForImport: (uid: string) => ['leaves', uid, 'employees-for-import'] as const,
  employeesForRequest: (uid: string) => ['leaves', uid, 'employees-for-request'] as const,
  types: (uid: string) => ['leaves', uid, 'types'] as const,
  holidays: (uid: string) => ['leaves', uid, 'holidays'] as const,
  balances: (uid: string) => ['leaves', uid, 'balances'] as const,
  activePolicy: (uid: string) => ['leaves', uid, 'active-policy'] as const,
  absence: (uid: string) => ['leaves', uid, 'absence'] as const,
  attendanceHints: (uid: string, key: string) => ['leaves', uid, 'attendance-hints', key] as const,
  activeRiders: (uid: string) => ['leaves', uid, 'active-riders'] as const,
};
