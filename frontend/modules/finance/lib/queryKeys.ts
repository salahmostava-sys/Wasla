export const financeQueryKeys = {
  summary: (uid: string, month: string) => ['finance', uid, month] as const,
  platformStats: (uid: string, month: string) => ['finance', uid, 'platform-stats', month] as const,
};

/** The shapes useTreasury has always used; `prefix` keys are for invalidating every user/range at once. */
export const treasuryQueryKeys = {
  accounts: (uid: string) => ['treasury_accounts', uid] as const,
  apps: (uid: string) => ['treasury_apps', uid] as const,
  categories: (uid: string) => ['treasury_categories', uid] as const,
  balances: (uid: string) => ['treasury_balances', uid] as const,
  transactions: (uid: string, from: string, to: string) => ['treasury_transactions', uid, from, to] as const,
  prefix: {
    accounts: ['treasury_accounts'] as const,
    balances: ['treasury_balances'] as const,
    categories: ['treasury_categories'] as const,
    transactions: ['treasury_transactions'] as const,
  },
};
