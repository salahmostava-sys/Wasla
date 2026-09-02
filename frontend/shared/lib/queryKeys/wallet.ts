/**
 * Query keys for wallet data that is visible through the current session.
 *
 * The authenticated user id is part of every key so a later account in the
 * same browser cannot resolve data from an earlier account's cache entry.
 */
export const walletQueryKeys = {
  all: ['wallet'] as const,
  forUser: (uid: string) => ['wallet', uid] as const,
  balances: (uid: string) => ['wallet', uid, 'balances'] as const,
  history: (uid: string, employeeId: string) => ['wallet', uid, 'history', employeeId] as const,
};
