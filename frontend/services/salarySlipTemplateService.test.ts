import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

type ChainCall = { table: string; method: string; args: unknown[] };

const { tableResults, chainCalls, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const chainCallsLocal: ChainCall[] = [];
  return {
    tableResults: tableResultsLocal,
    chainCalls: chainCallsLocal,
    // The shared query builder is a thenable proxy that swallows its arguments, so
    // it cannot show *which* rows a statement targeted. This wrapper delegates the
    // awaiting to it and records the chain (`update({...}).eq('id', x)`) on the way
    // through — the service's whole job is picking the right statements in the right
    // order, and that is otherwise invisible.
    fromMock: vi.fn((table: string) => {
      const builder = createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }) as Record<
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

    it('rethrows the postgrest error object unchanged', async () => {
      const error = { message: 'permission denied for table', code: '42501' };
      tableResults[TABLE] = { data: null, error };

      await expect(salarySlipTemplateService.getAll()).rejects.toBe(error);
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

    it('throws when the insert fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('duplicate key value') };

      await expect(salarySlipTemplateService.create(newTemplatePayload(false))).rejects.toThrow(
        'duplicate key value'
      );
    });

    it('leaves the previous default cleared when the insert of the replacement fails', async () => {
      tableResults[TABLE] = { data: null, error: new Error('check constraint violated') };

      await expect(salarySlipTemplateService.create(newTemplatePayload(true))).rejects.toThrow(
        'check constraint violated'
      );
      // The unset ran first and is never rolled back, so the organisation is left
      // with no default template at all.
      expect(chain()[0]).toEqual(['update', { is_default: false }]);
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('resolves even when clearing the previous default fails, allowing two defaults', async () => {
      // Only the first `from()` (the unset) fails; the insert succeeds.
      fromMock.mockImplementationOnce(() =>
        createQueryBuilder({ data: null, error: new Error('row level security') }) as Record<string, unknown>
      );
      tableResults[TABLE] = { data: template({ id: 'tpl-new', is_default: true }), error: null };

      const result = await salarySlipTemplateService.create(newTemplatePayload(true));

      expect(result).toEqual(template({ id: 'tpl-new', is_default: true }));
    });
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

    it('resolves even when unsetting the other rows fails, allowing two defaults', async () => {
      // Only the first `from()` (the neq unset) fails; the promotion succeeds.
      fromMock.mockImplementationOnce(() =>
        createQueryBuilder({ data: null, error: new Error('row level security') }) as Record<string, unknown>
      );
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.setDefault('tpl-1')).resolves.toBeUndefined();
    });
  });
});
