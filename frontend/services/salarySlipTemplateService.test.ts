import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

type ChainCall = { table: string; method: string; args: unknown[] };

const { tableResults, tableQueues, chainCalls, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  // Per-table FIFO, for tests where the same table is hit twice (unset, then
  // insert/update) and each call needs its own payload rather than sharing one.
  const tableQueuesLocal: Record<string, MockQueryResult[]> = {};
  const chainCallsLocal: ChainCall[] = [];
  return {
    tableResults: tableResultsLocal,
    tableQueues: tableQueuesLocal,
    chainCalls: chainCallsLocal,
    // The shared query builder is a thenable proxy that swallows its arguments, so
    // it cannot show *which* rows a statement targeted. This wrapper delegates the
    // awaiting to it and records the chain (`update({...}).eq('id', x)`) on the way
    // through — the service's whole job is picking the right statements in the right
    // order, and that is otherwise invisible.
    fromMock: vi.fn((table: string) => {
      const queued = tableQueuesLocal[table];
      const next = queued && queued.length > 0 ? queued.shift() : undefined;
      const builder = createQueryBuilder(next ?? tableResultsLocal[table] ?? { data: null, error: null }) as Record<
        string,
        unknown
      >;
      const recorder: Record<string, unknown> = new Proxy(
        {},
        {
          get(_target, prop) {
            const name = String(prop);
            if (name === 'then' || name === 'catch' || name === 'finally') return builder[name];
            return (...args: unknown[]) => {
              chainCallsLocal.push({ table, method: name, args });
              return recorder;
            };
          },
        }
      );
      return recorder;
    }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { salarySlipTemplateService, type SalarySlipTemplate } from './salarySlipTemplateService';
import { ServiceError } from '@services/serviceError';

const TABLE = 'salary_slip_templates';

/** The recorded chain as `[method, ...args]` tuples, in call order. */
const chain = () => chainCalls.map((call) => [call.method, ...call.args]);

const template = (overrides: Partial<SalarySlipTemplate> = {}): SalarySlipTemplate => ({
  id: 'tpl-1',
  name: 'Default slip',
  header_html: '<h1>شركة وصلة</h1>',
  footer_html: '<footer>ختم</footer>',
  selected_columns: ['name', 'basic_salary', 'net_salary'],
  is_default: false,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
  ...overrides,
});

const newTemplatePayload = (is_default: boolean) => ({
  name: 'Ramadan slip',
  header_html: '<h1>H</h1>',
  footer_html: '<p>F</p>',
  selected_columns: ['name', 'net_salary'],
  is_default,
});

describe('salarySlipTemplateService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tableQueues)) delete tableQueues[key];
    chainCalls.length = 0;
  });

  describe('getAll', () => {
    it('selects every column newest-first and returns the rows verbatim', async () => {
      const rows = [template({ id: 'tpl-2', created_at: '2026-03-02T00:00:00Z' }), template()];
      tableResults[TABLE] = { data: rows, error: null };

      const result = await salarySlipTemplateService.getAll();

      expect(fromMock).toHaveBeenCalledWith(TABLE);
      expect(chain()).toEqual([
        ['select', '*'],
        ['order', 'created_at', { ascending: false }],
      ]);
      expect(result).toEqual(rows);
      // No mapping/normalisation layer: callers get the exact row objects back.
      expect(result[0]).toBe(rows[0]);
    });

    it('returns an empty array when the table has no rows', async () => {
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.getAll()).resolves.toEqual([]);
    });

    it('passes malformed rows straight through without defaulting selected_columns', async () => {
      // The `as unknown as` cast means a NULL column reaches the renderer as null
      // rather than as the empty array the type promises.
      tableResults[TABLE] = { data: [{ id: 'tpl-9', selected_columns: null }], error: null };

      const result = await salarySlipTemplateService.getAll();

      expect(result).toEqual([{ id: 'tpl-9', selected_columns: null }]);
    });

    it('wraps a permission error as a ServiceError with the sanitized Arabic message', async () => {
      const error = { message: 'permission denied for table', code: '42501' };
      tableResults[TABLE] = { data: null, error };

      const thrown = await salarySlipTemplateService.getAll().then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.');
      // The original Postgrest error (with `code`) survives as `cause`.
      expect((thrown as ServiceError).cause).toBe(error);
    });
  });

  describe('getDefault', () => {
    it('filters on is_default and returns the matched row', async () => {
      const row = template({ is_default: true });
      tableResults[TABLE] = { data: row, error: null };

      const result = await salarySlipTemplateService.getDefault();

      expect(chain()).toEqual([
        ['select', '*'],
        ['eq', 'is_default', true],
        ['maybeSingle'],
      ]);
      expect(result).toEqual(row);
    });

    it('returns null when no template is marked default instead of falling back to any template', async () => {
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.getDefault()).resolves.toBeNull();
    });

    it('throws when the lookup fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('maybeSingle failed') };

      await expect(salarySlipTemplateService.getDefault()).rejects.toThrow('maybeSingle failed');
    });
  });

  describe('create', () => {
    it('inserts a non-default template with a single statement and returns the created row', async () => {
      const created = template({ id: 'tpl-new' });
      tableResults[TABLE] = { data: created, error: null };
      const payload = newTemplatePayload(false);

      const result = await salarySlipTemplateService.create(payload);

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(chain()).toEqual([['insert', payload], ['select'], ['single']]);
      expect(result).toEqual(created);
    });

    it('clears the previous default before inserting a default template', async () => {
      tableResults[TABLE] = { data: template({ id: 'tpl-new', is_default: true }), error: null };
      const payload = newTemplatePayload(true);

      await salarySlipTemplateService.create(payload);

      expect(fromMock).toHaveBeenCalledTimes(2);
      expect(chain()).toEqual([
        ['update', { is_default: false }],
        ['eq', 'is_default', true],
        ['insert', payload],
        ['select'],
        ['single'],
      ]);
    });

    it('throws the sanitized Arabic message when the insert fails on a duplicate key', async () => {
      const dbError = new Error('duplicate key value');
      tableResults[TABLE] = { data: null, error: dbError };

      const thrown = await salarySlipTemplateService
        .create(newTemplatePayload(false))
        .then(() => null)
        .catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('هذا السجل موجود مسبقاً.');
      expect((thrown as ServiceError).cause).toBe(dbError);
    });

    it('leaves the previous default cleared when the insert of the replacement fails', async () => {
      // The unset (first from()) succeeds; only the insert (second from()) fails.
      tableQueues[TABLE] = [
        { data: null, error: null },
        { data: null, error: new Error('check constraint violated') },
      ];

      await expect(salarySlipTemplateService.create(newTemplatePayload(true))).rejects.toThrow(
        'check constraint violated'
      );
      // The unset ran first and is never rolled back, so the organisation is left
      // with no default template at all.
      expect(chain()[0]).toEqual(['update', { is_default: false }]);
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('throws when clearing the previous default fails, instead of inserting a second default', async () => {
      // Regression: this used to be unchecked, so a failed unset here (only the
      // first from() fails; the insert would still succeed) silently left two
      // rows with is_default = true — and getDefault()'s maybeSingle() then
      // throws PGRST116 ("more than one row returned") for every caller.
      fromMock.mockImplementationOnce(() =>
        createQueryBuilder({ data: null, error: new Error('row level security') }) as Record<string, unknown>
      );
      tableResults[TABLE] = { data: template({ id: 'tpl-new', is_default: true }), error: null };

      await expect(salarySlipTemplateService.create(newTemplatePayload(true))).rejects.toThrow(
        'row level security',
      );
      // The insert must never run once the clear has failed.
      expect(fromMock).toHaveBeenCalledTimes(1);
    });
  });

  it('saves the selected columns on the current default without changing its status', async () => {
    const updated = template({ is_default: true, selected_columns: ['name'] });
    tableResults[TABLE] = { data: updated, error: null };

    await expect(salarySlipTemplateService.saveDefaultColumns('tpl-1', ['name'])).resolves.toEqual(updated);
    expect(chain().filter(([method]) => method === 'update')).toEqual([
      ['update', { selected_columns: ['name'] }],
    ]);
  });

  it('uses the default created by a concurrent first save', async () => {
    const current = template({ is_default: true });
    const updated = { ...current, selected_columns: ['netSalary'] };
    tableQueues[TABLE] = [
      { data: null, error: { code: '23505', message: 'Default already exists' } },
      { data: current, error: null },
      { data: updated, error: null },
    ];

    await expect(salarySlipTemplateService.saveDefaultColumns(undefined, ['netSalary'])).resolves.toEqual(updated);
    expect(chain().filter(([method]) => method === 'update')).toEqual([
      ['update', { selected_columns: ['netSalary'] }],
    ]);
  });

  describe('update', () => {
    it('updates only the addressed row when is_default is not part of the patch', async () => {
      const updated = template({ name: 'Renamed' });
      tableResults[TABLE] = { data: updated, error: null };

      const result = await salarySlipTemplateService.update('tpl-1', { name: 'Renamed' });

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(chain()).toEqual([
        ['update', { name: 'Renamed' }],
        ['eq', 'id', 'tpl-1'],
        ['select'],
        ['single'],
      ]);
      expect(result).toEqual(updated);
    });

    it('does not clear other rows when is_default is explicitly false', async () => {
      tableResults[TABLE] = { data: template(), error: null };

      await salarySlipTemplateService.update('tpl-1', { is_default: false });

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(chain()).toEqual([
        ['update', { is_default: false }],
        ['eq', 'id', 'tpl-1'],
        ['select'],
        ['single'],
      ]);
    });

    it('clears every current default before promoting the addressed row', async () => {
      tableResults[TABLE] = { data: template({ is_default: true }), error: null };
      const patch = { is_default: true, name: 'Promoted' };

      await salarySlipTemplateService.update('tpl-1', patch);

      expect(fromMock).toHaveBeenCalledTimes(2);
      expect(chain()).toEqual([
        ['update', { is_default: false }],
        ['eq', 'is_default', true],
        // The blanket unset also clears the target row; the second statement is what
        // sets it back, so the patch object itself must still carry is_default.
        ['update', patch],
        ['eq', 'id', 'tpl-1'],
        ['select'],
        ['single'],
      ]);
    });

    it('throws when the update fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('no rows updated') };

      await expect(salarySlipTemplateService.update('tpl-1', { name: 'x' })).rejects.toThrow('no rows updated');
    });

    it('throws when clearing the previous default fails, instead of promoting a second one', async () => {
      fromMock.mockImplementationOnce(() =>
        createQueryBuilder({ data: null, error: new Error('row level security') }) as Record<string, unknown>
      );
      tableResults[TABLE] = { data: template({ is_default: true }), error: null };

      await expect(
        salarySlipTemplateService.update('tpl-1', { is_default: true, name: 'Promoted' }),
      ).rejects.toThrow('row level security');
      // The promoting update must never run once the clear has failed.
      expect(fromMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('delete', () => {
    it('deletes the addressed row and resolves with undefined', async () => {
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.delete('tpl-1')).resolves.toBeUndefined();
      expect(chain()).toEqual([['delete'], ['eq', 'id', 'tpl-1']]);
    });

    it('throws when the delete fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('foreign key violation') };

      await expect(salarySlipTemplateService.delete('tpl-1')).rejects.toThrow('foreign key violation');
    });
  });

  describe('setDefault', () => {
    it('unsets every other row before marking the target as default', async () => {
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.setDefault('tpl-1')).resolves.toBeUndefined();

      expect(fromMock).toHaveBeenCalledTimes(2);
      expect(chain()).toEqual([
        ['update', { is_default: false }],
        ['neq', 'id', 'tpl-1'],
        ['update', { is_default: true }],
        ['eq', 'id', 'tpl-1'],
      ]);
    });

    it('throws when marking the target as default fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('update denied') };

      await expect(salarySlipTemplateService.setDefault('tpl-1')).rejects.toThrow('update denied');
    });

    it('throws when unsetting the other rows fails, instead of allowing two defaults', async () => {
      // Regression: this was unchecked, so a failed neq-unset (only the first
      // from() fails; the promotion would still succeed) left the previous
      // default in place while `id` was also promoted — two rows with
      // is_default = true.
      fromMock.mockImplementationOnce(() =>
        createQueryBuilder({ data: null, error: new Error('row level security') }) as Record<string, unknown>
      );
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.setDefault('tpl-1')).rejects.toThrow('row level security');
      // The promoting update must never run once the clear has failed.
      expect(fromMock).toHaveBeenCalledTimes(1);
    });
  });
});
