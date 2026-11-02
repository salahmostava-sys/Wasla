export const dashboardQueryKeys = {
  performance: (uid: string, month: string) => ['performance-dashboard', uid, month] as const,
};
