import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, tableQueues, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  // Per-table FIFO of results, used by the paginating reads (getTransactions /
  // getAccountBalances) where a single `from(table)` name is hit several times
  // with a different expected payload each time.
  const tableQueuesLocal: Record<string, MockQueryResult[]> = {};
  return {
    tableResults: tableResultsLocal,
    tableQueues: tableQueuesLocal,
    fromMock: vi.fn((table: string) => {
      const queued = tableQueuesLocal[table];
      const next = queued && queued.length > 0 ? queued.shift() : undefined;
      return createQueryBuilder(next ?? tableResultsLocal[table] ?? { data: null, error: null });
    }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { treasuryService } from './treasuryService';

/** Queue the exact payloads a table returns, in call order. */
function queueTransactionPages(...pages: MockQueryResult[]) {
  tableQueues.treasury_transactions = pages;
}

function makeRows(count: number, row: (i: number) => Record<string, unknown>) {
  return Array.from({ length: count }, (_, i) => row(i));
}

/**
 * The shared query builder proxy answers every chained method with itself and keeps no
 * record of the arguments, so a call's filters/order can't be inspected through it. This
 * builder behaves the same way (chain, then await → result) but remembers every call, which
 * is what lets a pagination fix be pinned against a real ORDER BY regression.
 */
type RecordingBuilder = Promise<MockQueryResult> & {
  select: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  gte: ReturnType<typeof vi.fn>;
  lte: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
};

function createRecordingBuilder(result: MockQueryResult): RecordingBuilder {
  const builder = Promise.resolve(result) as RecordingBuilder;
  builder.select = vi.fn(() => builder);
  builder.eq = vi.fn(() => builder);
  builder.gte = vi.fn(() => builder);
  builder.lte = vi.fn(() => builder);
  builder.order = vi.fn(() => builder);
  builder.range = vi.fn(() => builder);
  return builder;
}

const ACCOUNT_ONE = {
  id: 'acc-1',
  name: 'Bank',
  type: 'bank',
  initial_balance: 1000,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

describe('treasuryService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tableQueues)) delete tableQueues[key];
  });

  describe('getAccounts', () => {
    it('returns the active accounts unchanged', async () => {
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      await expect(treasuryService.getAccounts()).resolves.toEqual([ACCOUNT_ONE]);
      expect(fromMock).toHaveBeenCalledWith('treasury_accounts');
    });

    it('throws with the supabase message when the query fails', async () => {
      tableResults.treasury_accounts = { data: null, error: new Error('accounts down') };
      await expect(treasuryService.getAccounts()).rejects.toThrow('accounts down');
    });
  });

  describe('getApps', () => {
    it('returns the id/name pairs', async () => {
      tableResults.apps = { data: [{ id: 'app-1', name: 'Jahez' }], error: null };
      await expect(treasuryService.getApps()).resolves.toEqual([{ id: 'app-1', name: 'Jahez' }]);
      expect(fromMock).toHaveBeenCalledWith('apps');
    });

    it('throws when the apps query fails', async () => {
      tableResults.apps = { data: null, error: new Error('apps down') };
      await expect(treasuryService.getApps()).rejects.toThrow('apps down');
    });
  });

  describe('createAccount', () => {
    it('returns the inserted row', async () => {
      tableResults.treasury_accounts = { data: { ...ACCOUNT_ONE, id: 'new-acc' }, error: null };
      const created = await treasuryService.createAccount({ name: 'Cash', type: 'cash' } as never);
      expect(created).toEqual({ ...ACCOUNT_ONE, id: 'new-acc' });
    });

    it('throws when the insert fails', async () => {
      tableResults.treasury_accounts = { data: null, error: new Error('duplicate key') };
      await expect(
        treasuryService.createAccount({ name: 'Cash', type: 'cash' } as never),
      ).rejects.toThrow('هذا السجل موجود مسبقاً.');
    });
  });

  describe('updateAccount', () => {
    it('resolves with undefined even when supabase echoes a row back', async () => {
      tableResults.treasury_accounts = { data: { id: 'acc-1', name: 'Renamed' }, error: null };
      await expect(treasuryService.updateAccount('acc-1', { name: 'Renamed' })).resolves.toBeUndefined();
    });

    it('throws when the update fails', async () => {
      tableResults.treasury_accounts = { data: null, error: new Error('update failed') };
      await expect(treasuryService.updateAccount('acc-1', { name: 'x' })).rejects.toThrow('update failed');
    });
  });

  describe('deactivateAccount', () => {
    it('soft-deletes by flipping is_active on the addressed row', async () => {
      const eq = vi.fn().mockResolvedValue({ error: null });
      const update = vi.fn().mockReturnValue({ eq });
      fromMock.mockImplementationOnce(() => ({ update }) as never);

      await treasuryService.deactivateAccount('acc-7');

      expect(update).toHaveBeenCalledWith({ is_active: false });
      expect(eq).toHaveBeenCalledWith('id', 'acc-7');
    });

    it('throws when the soft-delete fails', async () => {
      tableResults.treasury_accounts = { data: null, error: new Error('deactivate failed') };
      await expect(treasuryService.deactivateAccount('acc-1')).rejects.toThrow('deactivate failed');
    });
  });

  describe('getCategories', () => {
    it('returns the active categories', async () => {
      tableResults.treasury_categories = { data: [{ id: 'cat-1', name: 'Fuel' }], error: null };
      await expect(treasuryService.getCategories()).resolves.toEqual([{ id: 'cat-1', name: 'Fuel' }]);
    });

    it('throws when the categories query fails', async () => {
      tableResults.treasury_categories = { data: null, error: new Error('categories down') };
      await expect(treasuryService.getCategories()).rejects.toThrow('categories down');
    });
  });

  describe('createCategory', () => {
    it('returns the inserted category', async () => {
      tableResults.treasury_categories = { data: { id: 'cat-9', name: 'Rent' }, error: null };
      await expect(
        treasuryService.createCategory({ name: 'Rent', type: 'expense' } as never),
      ).resolves.toEqual({ id: 'cat-9', name: 'Rent' });
    });

    it('throws when the category insert fails', async () => {
      tableResults.treasury_categories = { data: null, error: new Error('insert failed') };
      await expect(
        treasuryService.createCategory({ name: 'Rent', type: 'expense' } as never),
      ).rejects.toThrow('insert failed');
    });
  });

  describe('deactivateCategory', () => {
    it('flips is_active instead of deleting the category', async () => {
      const eq = vi.fn().mockResolvedValue({ error: null });
      const update = vi.fn().mockReturnValue({ eq });
      fromMock.mockImplementationOnce(() => ({ update }) as never);

      await treasuryService.deactivateCategory('cat-3');

      expect(update).toHaveBeenCalledWith({ is_active: false });
      expect(eq).toHaveBeenCalledWith('id', 'cat-3');
    });

    it('throws when the category soft-delete fails', async () => {
      tableResults.treasury_categories = { data: null, error: new Error('deactivate failed') };
      await expect(treasuryService.deactivateCategory('cat-1')).rejects.toThrow('deactivate failed');
    });
  });

  describe('getTransactions', () => {
    it('returns a short first page without asking for a second one', async () => {
      const rows = [
        { id: 't1', amount: 10, account: { name: 'Bank' } },
        { id: 't2', amount: 20, account: { name: 'Cash' } },
      ];
      tableResults.treasury_transactions = { data: rows, error: null };

      const result = await treasuryService.getTransactions('2026-01-01', '2026-01-31');

      expect(result).toEqual(rows);
      expect(fromMock).toHaveBeenCalledTimes(1);
    });

    it('returns an empty array when supabase returns null data', async () => {
      tableResults.treasury_transactions = { data: null, error: null };

      const result = await treasuryService.getTransactions('2026-01-01', '2026-01-31');

      expect(result).toEqual([]);
      expect(fromMock).toHaveBeenCalledTimes(1);
    });

    it('keeps paging while a full 1000-row page comes back and concatenates the pages', async () => {
      const page1 = makeRows(1000, i => ({ id: `p1-${i}` }));
      const page2 = [{ id: 'p2-0' }, { id: 'p2-1' }, { id: 'p2-2' }];
      queueTransactionPages({ data: page1, error: null }, { data: page2, error: null });

      const result = await treasuryService.getTransactions('2026-01-01', '2026-12-31');

      expect(result).toHaveLength(1003);
      expect(result[0]).toEqual({ id: 'p1-0' });
      expect(result[999]).toEqual({ id: 'p1-999' });
      expect(result[1002]).toEqual({ id: 'p2-2' });
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('stops after a full page followed by an empty page', async () => {
      queueTransactionPages(
        { data: makeRows(1000, i => ({ id: `p1-${i}` })), error: null },
        { data: [], error: null },
      );

      const result = await treasuryService.getTransactions('2026-01-01', '2026-12-31');

      expect(result).toHaveLength(1000);
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('throws when the first page fails', async () => {
      tableResults.treasury_transactions = { data: null, error: new Error('range failed') };
      await expect(treasuryService.getTransactions('2026-01-01', '2026-01-31')).rejects.toThrow('range failed');
    });

    it('throws instead of returning a partial result when a later page fails', async () => {
      queueTransactionPages(
        { data: makeRows(1000, i => ({ id: `p1-${i}` })), error: null },
        { data: null, error: new Error('page two failed') },
      );

      await expect(treasuryService.getTransactions('2026-01-01', '2026-12-31')).rejects.toThrow('page two failed');
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('orders by a unique column after the date columns, so tied rows page deterministically', async () => {
      // Regression: rows from a single bulk import can share both transaction_date
      // and created_at (constant within one DB transaction). Without a unique final
      // ORDER BY key, two separate .range() page queries have no guaranteed
      // agreement on the order of those tied rows, and a page boundary can return
      // the same row twice while dropping another.
      const builder = createRecordingBuilder({ data: [], error: null });
      fromMock.mockImplementationOnce(() => builder as never);

      await treasuryService.getTransactions('2026-01-01', '2026-01-31');

      expect(builder.order).toHaveBeenNthCalledWith(1, 'transaction_date', { ascending: false });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'created_at', { ascending: false });
      expect(builder.order).toHaveBeenNthCalledWith(3, 'id', { ascending: false });
      expect(builder.order).toHaveBeenCalledTimes(3);
      // The unique tiebreaker must be part of the ORDER BY that .range() pages over.
      expect(builder.order.mock.invocationCallOrder[2]).toBeLessThan(builder.range.mock.invocationCallOrder[0]);
    });
  });

  describe('createTransaction', () => {
    it('returns the inserted transaction row', async () => {
      const inserted = { id: 'tx-1', account_id: 'acc-1', type: 'expense', amount: 250 };
      tableResults.treasury_transactions = { data: inserted, error: null };

      await expect(
        treasuryService.createTransaction({ account_id: 'acc-1', amount: 250 } as never),
      ).resolves.toEqual(inserted);
    });

    it('surfaces a sanitised message for a foreign key violation', async () => {
      tableResults.treasury_transactions = {
        data: null,
        error: new Error('insert or update on table "treasury_transactions" violates foreign key constraint'),
      };

      await expect(
        treasuryService.createTransaction({ account_id: 'missing', amount: 250 } as never),
      ).rejects.toThrow('لا يمكن إتمام العملية لارتباط هذا السجل ببيانات أخرى في النظام.');
    });
  });

  describe('updateTransaction', () => {
    it('returns the updated row', async () => {
      const updated = { id: 'tx-1', amount: 999 };
      tableResults.treasury_transactions = { data: updated, error: null };

      await expect(treasuryService.updateTransaction('tx-1', { amount: 999 })).resolves.toEqual(updated);
    });

    it('throws when the update fails', async () => {
      tableResults.treasury_transactions = { data: null, error: new Error('tx update failed') };
      await expect(treasuryService.updateTransaction('tx-1', { amount: 1 })).rejects.toThrow('tx update failed');
    });
  });

  describe('deleteTransaction', () => {
    it('resolves with undefined on success', async () => {
      tableResults.treasury_transactions = { data: null, error: null };
      await expect(treasuryService.deleteTransaction('tx-1')).resolves.toBeUndefined();
    });

    it('throws when the delete fails', async () => {
      tableResults.treasury_transactions = { data: null, error: new Error('delete failed') };
      await expect(treasuryService.deleteTransaction('tx-1')).rejects.toThrow('delete failed');
    });
  });

  describe('getAccountBalances', () => {
    const accounts = [
      ACCOUNT_ONE,
      { id: 'acc-2', name: 'Cash', type: 'cash', initial_balance: 0, is_active: true, created_at: '2026-01-02T00:00:00Z' },
      { id: 'acc-3', name: 'Custody', type: 'custody', initial_balance: 500, is_active: true, created_at: '2026-01-03T00:00:00Z' },
    ];

    it('adds income and incoming transfers, subtracts expenses and outgoing transfers', async () => {
      tableResults.treasury_accounts = { data: accounts, error: null };
      // Call order is income, expense, transfers-out (account_id), transfers-in
      // (transfer_to_account_id) — the order of the Promise.all array.
      queueTransactionPages(
        {
          data: [
            { account_id: 'acc-1', amount: 300 },
            { account_id: 'acc-2', amount: 50 },
            { account_id: 'acc-unknown', amount: 9999 },
          ],
          error: null,
        },
        { data: [{ account_id: 'acc-1', amount: 120 }], error: null },
        { data: [{ account_id: 'acc-1', amount: 200 }, { account_id: 'acc-2', amount: 25 }], error: null },
        {
          data: [
            { transfer_to_account_id: 'acc-2', amount: 200 },
            { transfer_to_account_id: 'acc-1', amount: 25 },
          ],
          error: null,
        },
      );

      const balances = await treasuryService.getAccountBalances();

      expect(balances).toEqual([
        { ...accounts[0], total_in: 325, total_out: 320, current_balance: 1005 },
        { ...accounts[1], total_in: 250, total_out: 25, current_balance: 225 },
        { ...accounts[2], total_in: 0, total_out: 0, current_balance: 500 },
      ]);
    });

    it('coerces numeric strings from postgres numeric columns', async () => {
      tableResults.treasury_accounts = {
        data: [{ ...ACCOUNT_ONE, initial_balance: '10.25' }],
        error: null,
      };
      queueTransactionPages(
        { data: [{ account_id: 'acc-1', amount: '100.50' }], error: null },
        { data: [{ account_id: 'acc-1', amount: '0.25' }], error: null },
        { data: [], error: null },
        { data: [], error: null },
      );

      const [balance] = await treasuryService.getAccountBalances();

      expect(balance.total_in).toBe(100.5);
      expect(balance.total_out).toBe(0.25);
      expect(balance.current_balance).toBe(110.5);
    });

    it('counts a self-transfer on both sides so the balance is unchanged', async () => {
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      queueTransactionPages(
        { data: [], error: null },
        { data: [], error: null },
        { data: [{ account_id: 'acc-1', amount: 100 }], error: null },
        { data: [{ transfer_to_account_id: 'acc-1', amount: 100 }], error: null },
      );

      const [balance] = await treasuryService.getAccountBalances();

      expect(balance.total_in).toBe(100);
      expect(balance.total_out).toBe(100);
      expect(balance.current_balance).toBe(1000);
    });

    it('falls back to zero totals when every transaction query returns null data', async () => {
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      tableResults.treasury_transactions = { data: null, error: null };

      const [balance] = await treasuryService.getAccountBalances();

      expect(balance).toEqual({ ...ACCOUNT_ONE, total_in: 0, total_out: 0, current_balance: 1000 });
    });

    it('returns an empty array when there are no active accounts', async () => {
      tableResults.treasury_accounts = { data: [], error: null };
      tableResults.treasury_transactions = { data: [{ account_id: 'acc-1', amount: 100 }], error: null };

      await expect(treasuryService.getAccountBalances()).resolves.toEqual([]);
    });

    it('accumulates paged income rows beyond the 1000-row cap', async () => {
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      queueTransactionPages(
        { data: makeRows(1000, () => ({ account_id: 'acc-1', amount: 1 })), error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        // Second income page, requested only because the first one was full.
        { data: [{ account_id: 'acc-1', amount: 3 }, { account_id: 'acc-1', amount: 3 }], error: null },
      );

      const [balance] = await treasuryService.getAccountBalances();

      expect(balance.total_in).toBe(1006);
      expect(balance.current_balance).toBe(2006);
      expect(fromMock).toHaveBeenCalledTimes(6);
    });

    it('fails fast without querying transactions when the accounts query errors', async () => {
      tableResults.treasury_accounts = { data: null, error: new Error('accounts down') };

      await expect(treasuryService.getAccountBalances()).rejects.toThrow('accounts down');
      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(fromMock).not.toHaveBeenCalledWith('treasury_transactions');
    });

    it('throws when one of the transaction aggregations fails', async () => {
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      queueTransactionPages(
        { data: [], error: null },
        { data: null, error: new Error('expense aggregate failed') },
        { data: [], error: null },
        { data: [], error: null },
      );

      await expect(treasuryService.getAccountBalances()).rejects.toThrow('expense aggregate failed');
    });

    it('orders each paged aggregate query by a unique column before ranging over it', async () => {
      // Regression: fetchAllRows paged with .range() and NO order() at all. Postgres
      // gives no stable row order for OFFSET/LIMIT without an ORDER BY, so two pages
      // of the same balance computation could overlap or skip rows and silently
      // under- or over-count an account's balance.
      tableResults.treasury_accounts = { data: [ACCOUNT_ONE], error: null };
      const builder = createRecordingBuilder({ data: [], error: null });
      fromMock.mockImplementation((table: string) => (table === 'treasury_transactions' ? builder : createQueryBuilder({ data: [ACCOUNT_ONE], error: null })));

      await treasuryService.getAccountBalances();

      expect(builder.order).toHaveBeenCalledWith('id');
      expect(builder.order.mock.invocationCallOrder[0]).toBeLessThan(builder.range.mock.invocationCallOrder[0]);
    });
  });
});
