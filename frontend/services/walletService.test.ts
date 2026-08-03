import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import walletService, { type WalletTransaction } from './walletService';
import { ServiceError } from '@services/serviceError';

type RecordedCall = { method: string; args: unknown[] };

/**
 * Same thenable-proxy contract as the shared createQueryBuilder, but it records
 * every chained call. Money movements hinge on *which rows* the filters select
 * (clearWallet must scope to one employee, deleteTransaction to one row), and
 * the shared builder cannot see those arguments.
 */
function createRecordingBuilder(result: MockQueryResult) {
  const calls: RecordedCall[] = [];
  const proxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return (onFulfilled: (value: MockQueryResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
            Promise.resolve(result).then(onFulfilled, onRejected);
        }
        return (...args: unknown[]) => {
          calls.push({ method: String(prop), args });
          return proxy;
        };
      },
    },
  );
  return { builder: proxy, calls };
}

/** Queues a recording builder as the next `supabase.from(...)` result. */
function nextQuery(result: MockQueryResult = { data: null, error: null }) {
  const { builder, calls } = createRecordingBuilder(result);
  fromMock.mockReturnValueOnce(builder);
  return calls;
}

const argsFor = (calls: RecordedCall[], method: string) =>
  calls.filter((call) => call.method === method).map((call) => call.args);

const collection: WalletTransaction = {
  id: 'tx-1',
  employee_id: 'emp-1',
  transaction_type: 'collection',
  amount: 250.75,
  transaction_date: '2026-03-01',
  notes: null,
  created_at: '2026-03-01T08:00:00.000Z',
};

describe('walletService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
  });

  describe('getWalletBalances', () => {
    it('returns the balance rows verbatim, including zero and negative balances', async () => {
      tableResults.employee_wallet_balances = {
        data: [
          { employee_id: 'e1', employee_name: 'أحمد', employee_status: 'active', balance: 1250.5 },
          { employee_id: 'e2', employee_name: 'سالم', employee_status: 'active', balance: 0 },
          { employee_id: 'e3', employee_name: 'خالد', employee_status: 'active', balance: -75.25 },
        ],
        error: null,
      };

      const rows = await walletService.getWalletBalances();

      // No client-side filtering, rounding or clamping happens on the way out:
      // a debit balance must survive as a negative number.
      expect(rows).toEqual([
        { employee_id: 'e1', employee_name: 'أحمد', employee_status: 'active', balance: 1250.5 },
        { employee_id: 'e2', employee_name: 'سالم', employee_status: 'active', balance: 0 },
        { employee_id: 'e3', employee_name: 'خالد', employee_status: 'active', balance: -75.25 },
      ]);
    });

    it('reads the balances view filtered to employee_status = active and nothing else', async () => {
      const calls = nextQuery({ data: [], error: null });

      await walletService.getWalletBalances();

      expect(fromMock).toHaveBeenCalledWith('employee_wallet_balances');
      expect(argsFor(calls, 'select')).toEqual([['*']]);
      // Exactly one filter: status. Absconding is a sponsorship status, so it
      // must not be expressed here as an extra employee_status predicate.
      expect(argsFor(calls, 'eq')).toEqual([['employee_status', 'active']]);
    });

    it('wraps a permission error as a ServiceError with the sanitized Arabic message', async () => {
      const dbError = Object.assign(new Error('permission denied for view'), { code: '42501' });
      tableResults.employee_wallet_balances = { data: null, error: dbError };

      const thrown = await walletService.getWalletBalances().then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.');
      // The original Postgrest error (with `code`) survives as `cause`.
      expect((thrown as ServiceError).cause).toBe(dbError);
    });

    it('resolves to null rather than an empty array when Supabase returns null data', async () => {
      tableResults.employee_wallet_balances = { data: null, error: null };

      // Characterises the cast: there is no `?? []` fallback in the service.
      await expect(walletService.getWalletBalances()).resolves.toBeNull();
    });
  });

  describe('addTransaction', () => {
    it('returns the created row as a single object, not an array', async () => {
      tableResults.employee_wallet_transactions = { data: collection, error: null };

      const created = await walletService.addTransaction({
        employee_id: 'emp-1',
        transaction_type: 'collection',
        amount: 250.75,
        transaction_date: '2026-03-01',
        notes: null,
      });

      expect(created).toEqual(collection);
      expect(Array.isArray(created)).toBe(false);
    });

    it('sends the payload wrapped in an array and asks for the inserted row back', async () => {
      const calls = nextQuery({ data: collection, error: null });
      const payload = {
        employee_id: 'emp-1',
        transaction_type: 'deposit' as const,
        amount: 100,
        transaction_date: '2026-03-02',
        notes: 'إيداع نقدي',
      };

      await walletService.addTransaction(payload);

      expect(fromMock).toHaveBeenCalledWith('employee_wallet_transactions');
      // `insert([payload])` — the exact payload, with no server-side defaults,
      // id or created_at injected by the service.
      expect(argsFor(calls, 'insert')).toEqual([[[payload]]]);
      expect(argsFor(calls, 'select')).toEqual([[]]);
      expect(argsFor(calls, 'single')).toEqual([[]]);
    });

    it('performs no validation: a negative amount is forwarded to the database as-is', async () => {
      const calls = nextQuery({ data: { ...collection, amount: -500 }, error: null });

      const created = await walletService.addTransaction({
        employee_id: 'emp-1',
        transaction_type: 'collection',
        amount: -500,
        transaction_date: '2026-03-01',
        notes: null,
      });

      expect(argsFor(calls, 'insert')[0][0]).toEqual([
        expect.objectContaining({ amount: -500 }),
      ]);
      expect(created.amount).toBe(-500);
    });

    it('wraps a duplicate-key error and never returns a partial row', async () => {
      const dbError = Object.assign(new Error('duplicate key value violates unique constraint'), {
        code: '23505',
      });
      tableResults.employee_wallet_transactions = { data: null, error: dbError };

      const thrown = await walletService
        .addTransaction({
          employee_id: 'emp-1',
          transaction_type: 'deposit',
          amount: 100,
          transaction_date: '2026-03-01',
          notes: null,
        })
        .then(() => null)
        .catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('هذا السجل موجود مسبقاً.');
      expect((thrown as ServiceError).cause).toBe(dbError);
    });
  });

  describe('getEmployeeHistory', () => {
    it('returns the rows for that employee in the order Supabase supplied them', async () => {
      const older: WalletTransaction = { ...collection, id: 'tx-0', created_at: '2026-02-01T08:00:00.000Z' };
      tableResults.employee_wallet_transactions = { data: [collection, older], error: null };

      const history = await walletService.getEmployeeHistory('emp-1');

      expect(history).toEqual([collection, older]);
      expect(history.map((row) => row.id)).toEqual(['tx-1', 'tx-0']);
    });

    it('scopes to the employee id and asks for newest-first ordering', async () => {
      const calls = nextQuery({ data: [], error: null });

      await walletService.getEmployeeHistory('emp-7');

      expect(fromMock).toHaveBeenCalledWith('employee_wallet_transactions');
      expect(argsFor(calls, 'eq')).toEqual([['employee_id', 'emp-7']]);
      expect(argsFor(calls, 'order')).toEqual([['created_at', { ascending: false }]]);
    });

    it('returns an empty array for an employee with no transactions', async () => {
      tableResults.employee_wallet_transactions = { data: [], error: null };

      await expect(walletService.getEmployeeHistory('emp-new')).resolves.toEqual([]);
    });

    it('wraps a statement-timeout error with the sanitized Arabic message', async () => {
      const dbError = new Error('statement timeout');
      tableResults.employee_wallet_transactions = { data: null, error: dbError };

      const thrown = await walletService.getEmployeeHistory('emp-1').then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('انتهى وقت الاتصال بالخادم، يرجى المحاولة لاحقاً.');
      expect((thrown as ServiceError).cause).toBe(dbError);
    });
  });

  describe('deleteTransaction', () => {
    it('deletes by primary key only and resolves with undefined', async () => {
      const calls = nextQuery({ data: null, error: null });

      const result = await walletService.deleteTransaction('tx-1');

      expect(result).toBeUndefined();
      expect(fromMock).toHaveBeenCalledWith('employee_wallet_transactions');
      expect(argsFor(calls, 'delete')).toEqual([[]]);
      // A single `id` predicate — anything broader would delete other people's rows.
      expect(argsFor(calls, 'eq')).toEqual([['id', 'tx-1']]);
    });

    it('resolves silently when the id matches nothing (no row-count check)', async () => {
      tableResults.employee_wallet_transactions = { data: [], error: null };

      await expect(walletService.deleteTransaction('missing')).resolves.toBeUndefined();
    });

    it('wraps a foreign-key error with the sanitized Arabic message', async () => {
      const dbError = Object.assign(new Error('update or delete violates foreign key constraint'), {
        code: '23503',
      });
      tableResults.employee_wallet_transactions = { data: null, error: dbError };

      const thrown = await walletService.deleteTransaction('tx-1').then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe(
        'لا يمكن إتمام العملية لارتباط هذا السجل ببيانات أخرى في النظام.',
      );
      expect((thrown as ServiceError).cause).toBe(dbError);
    });
  });

  describe('clearWallet', () => {
    it('scopes the bulk delete to a single employee_id', async () => {
      const calls = nextQuery({ data: null, error: null });

      const result = await walletService.clearWallet('emp-9');

      expect(result).toBeUndefined();
      expect(fromMock).toHaveBeenCalledWith('employee_wallet_transactions');
      expect(argsFor(calls, 'delete')).toEqual([[]]);
      // Exactly one predicate, on employee_id: losing it would wipe the whole
      // transactions table instead of one wallet.
      expect(argsFor(calls, 'eq')).toEqual([['employee_id', 'emp-9']]);
    });

    it('wraps a permission error with the sanitized Arabic message', async () => {
      const dbError = new Error('permission denied for table employee_wallet_transactions');
      tableResults.employee_wallet_transactions = { data: null, error: dbError };

      const thrown = await walletService.clearWallet('emp-9').then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.');
      expect((thrown as ServiceError).cause).toBe(dbError);
    });
  });
});
