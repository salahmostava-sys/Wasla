export const financeQueryKeys = {
  summary: (uid: string, month: string) => ['finance', uid, month] as const,
  platformStats: (uid: string, month: string) => ['finance', uid, 'platform-stats', month] as const,
};
