export const employeeQueryKeys = {
  root: ['employees'] as const,
  list: (userId: string) => ['employees', userId] as const,
};
