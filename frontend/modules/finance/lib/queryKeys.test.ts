import { describe, expect, it } from 'vitest';
import { financeQueryKeys, treasuryQueryKeys } from './queryKeys';

describe('financeQueryKeys', () => {
  it('keeps monthly finance data isolated by authenticated user and month', () => {
    expect(financeQueryKeys.summary('user-a', '2026-04')).toEqual(['finance', 'user-a', '2026-04']);
    expect(financeQueryKeys.summary('user-a', '2026-04')).not.toEqual(
      financeQueryKeys.summary('user-b', '2026-04'),
    );
    expect(financeQueryKeys.summary('user-a', '2026-04')).not.toEqual(
      financeQueryKeys.summary('user-a', '2026-05'),
    );
  });

  it('keeps platform stats in a separate user-and-month scoped family', () => {
    expect(financeQueryKeys.platformStats('user-a', '2026-04')).toEqual([
      'finance', 'user-a', 'platform-stats', '2026-04',
    ]);
  });
});

describe('treasuryQueryKeys', () => {
  // Pinned to the literal arrays useTreasury used before the keys were named.
  it('produces exactly the historical inline keys', () => {
    expect(treasuryQueryKeys.accounts('u1')).toEqual(['treasury_accounts', 'u1']);
    expect(treasuryQueryKeys.apps('u1')).toEqual(['treasury_apps', 'u1']);
    expect(treasuryQueryKeys.categories('u1')).toEqual(['treasury_categories', 'u1']);
    expect(treasuryQueryKeys.balances('u1')).toEqual(['treasury_balances', 'u1']);
    expect(treasuryQueryKeys.transactions('u1', '2026-10-01', '2026-10-31')).toEqual([
      'treasury_transactions', 'u1', '2026-10-01', '2026-10-31',
    ]);
  });

  it('exposes the prefix keys used for invalidation', () => {
    expect(treasuryQueryKeys.prefix).toEqual({
      accounts: ['treasury_accounts'],
      balances: ['treasury_balances'],
      categories: ['treasury_categories'],
      transactions: ['treasury_transactions'],
    });
  });
});
