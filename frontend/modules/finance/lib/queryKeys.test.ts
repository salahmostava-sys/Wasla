import { describe, expect, it } from 'vitest';
import { financeQueryKeys } from './queryKeys';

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
