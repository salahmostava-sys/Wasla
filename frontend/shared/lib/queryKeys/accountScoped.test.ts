import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { settingsQueryKeys } from './settings';
import { violationQueryKeys } from './violations';
import { walletQueryKeys } from './wallet';

const UID_A = 'user-a';
const UID_B = 'user-b';

const activityKey = (uid: string, page = 0, search = '') => settingsQueryKeys.activityLog(
  uid,
  page,
  25,
  'all',
  'all',
  'all',
  search,
);

describe('account-scoped query keys', () => {
  it('keeps every sensitive cache family distinct between authenticated users', () => {
    const pairs = [
      [walletQueryKeys.balances(UID_A), walletQueryKeys.balances(UID_B)],
      [walletQueryKeys.history(UID_A, 'employee-1'), walletQueryKeys.history(UID_B, 'employee-1')],
      [violationQueryKeys.table(UID_A), violationQueryKeys.table(UID_B)],
      [violationQueryKeys.reviewQueue(UID_A), violationQueryKeys.reviewQueue(UID_B)],
      [violationQueryKeys.reviewEmployees(UID_A), violationQueryKeys.reviewEmployees(UID_B)],
      [violationQueryKeys.reviewRentalPlates(UID_A), violationQueryKeys.reviewRentalPlates(UID_B)],
      [violationQueryKeys.rentalCharges(UID_A), violationQueryKeys.rentalCharges(UID_B)],
      [settingsQueryKeys.profile(UID_A), settingsQueryKeys.profile(UID_B)],
      [settingsQueryKeys.users(UID_A), settingsQueryKeys.users(UID_B)],
      [settingsQueryKeys.allPermissionRows(UID_A), settingsQueryKeys.allPermissionRows(UID_B)],
      [settingsQueryKeys.auditUsers(UID_A), settingsQueryKeys.auditUsers(UID_B)],
      [activityKey(UID_A), activityKey(UID_B)],
      [settingsQueryKeys.salarySchemes(UID_A), settingsQueryKeys.salarySchemes(UID_B)],
      [leaveQueryKeys.requests(UID_A), leaveQueryKeys.requests(UID_B)],
      [leaveQueryKeys.ledger(UID_A, 'employee-1'), leaveQueryKeys.ledger(UID_B, 'employee-1')],
      [leaveQueryKeys.employeesForImport(UID_A), leaveQueryKeys.employeesForImport(UID_B)],
      [leaveQueryKeys.employeesForRequest(UID_A), leaveQueryKeys.employeesForRequest(UID_B)],
      [leaveQueryKeys.types(UID_A), leaveQueryKeys.types(UID_B)],
      [leaveQueryKeys.holidays(UID_A), leaveQueryKeys.holidays(UID_B)],
      [leaveQueryKeys.balances(UID_A), leaveQueryKeys.balances(UID_B)],
      [leaveQueryKeys.activePolicy(UID_A), leaveQueryKeys.activePolicy(UID_B)],
    ] as const;

    for (const [keyA, keyB] of pairs) {
      expect(keyA).not.toEqual(keyB);
      expect(keyA).toContain(UID_A);
      expect(keyB).toContain(UID_B);
    }
  });

  it('is stable for the same user and inputs', () => {
    expect(walletQueryKeys.history(UID_A, 'employee-1')).toEqual(
      walletQueryKeys.history(UID_A, 'employee-1'),
    );
    expect(activityKey(UID_A, 2, 'salary')).toEqual(activityKey(UID_A, 2, 'salary'));
    expect(violationQueryKeys.reviewQueue(UID_A)).toEqual(violationQueryKeys.reviewQueue(UID_A));
  });

  it('preserves meaningful entity and filter isolation', () => {
    expect(walletQueryKeys.history(UID_A, 'employee-1')).not.toEqual(
      walletQueryKeys.history(UID_A, 'employee-2'),
    );
    expect(activityKey(UID_A, 0, 'salary')).not.toEqual(activityKey(UID_A, 1, 'salary'));
    expect(activityKey(UID_A, 0, 'salary')).not.toEqual(activityKey(UID_A, 0, 'finance'));
  });

  it('does not resolve User A data for a User B observer after an account switch', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(walletQueryKeys.balances(UID_A), { total: 1250 });
    queryClient.setQueryData(violationQueryKeys.reviewQueue(UID_A), [{ id: 'review-a' }]);

    const walletObserver = new QueryObserver(queryClient, {
      queryKey: walletQueryKeys.balances(UID_B),
      queryFn: async () => ({ total: 0 }),
      enabled: false,
    });
    const violationObserver = new QueryObserver(queryClient, {
      queryKey: violationQueryKeys.reviewQueue(UID_B),
      queryFn: async () => [],
      enabled: false,
    });

    expect(walletObserver.getCurrentResult().data).toBeUndefined();
    expect(violationObserver.getCurrentResult().data).toBeUndefined();
    walletObserver.destroy();
    violationObserver.destroy();
    queryClient.clear();
  });

  it('invalidates only the authenticated user family', async () => {
    const queryClient = new QueryClient();
    const walletA = walletQueryKeys.balances(UID_A);
    const walletB = walletQueryKeys.balances(UID_B);
    const violationA = violationQueryKeys.reviewQueue(UID_A);
    const violationB = violationQueryKeys.reviewQueue(UID_B);
    const leavesA = leaveQueryKeys.requests(UID_A);
    const leavesB = leaveQueryKeys.requests(UID_B);
    queryClient.setQueryData(leavesA, [{ id: 'a' }]);
    queryClient.setQueryData(leavesB, [{ id: 'b' }]);
    queryClient.setQueryData(walletA, { total: 1 });
    queryClient.setQueryData(walletB, { total: 2 });
    queryClient.setQueryData(violationA, [{ id: 'a' }]);
    queryClient.setQueryData(violationB, [{ id: 'b' }]);

    await queryClient.invalidateQueries({ queryKey: walletQueryKeys.forUser(UID_A) });
    await queryClient.invalidateQueries({ queryKey: violationQueryKeys.forUser(UID_A) });
    await queryClient.invalidateQueries({ queryKey: leaveQueryKeys.all(UID_A) });

    expect(queryClient.getQueryState(walletA)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(walletB)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(violationA)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(violationB)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(leavesA)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(leavesB)?.isInvalidated).toBe(false);
    queryClient.clear();
  });

  it('does not place credentials or tokens in any account-scoped key', () => {
    const keys = [
      walletQueryKeys.balances(UID_A),
      walletQueryKeys.history(UID_A, 'employee-1'),
      violationQueryKeys.reviewQueue(UID_A),
      violationQueryKeys.rentalCharges(UID_A),
      leaveQueryKeys.requests(UID_A),
      settingsQueryKeys.profile(UID_A),
      activityKey(UID_A),
    ];
    const serialized = JSON.stringify(keys);
    expect(serialized).not.toMatch(/token|secret|credential|jwt|service[-_ ]?key/i);
  });
});
