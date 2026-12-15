import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, tableQueues, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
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

import { salarySlipTemplateService, type SalarySlipTemplate } from './salarySlipTemplateService';
import { ServiceError } from '@services/serviceError';

const TABLE = 'salary_slip_templates';

const template = (overrides: Partial<SalarySlipTemplate> = {}): SalarySlipTemplate => ({
  id: 'tpl-1',
  name: 'Default slip',
  header_html: '',
  footer_html: '',
  selected_columns: ['name', 'platformTotal', 'netSalary'],
  is_default: true,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
  ...overrides,
});

describe('salarySlipTemplateService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tableQueues)) Reflect.deleteProperty(tableQueues, key);
  });

  describe('getDefault', () => {
    it('returns the default template when one exists', async () => {
      const row = template();
      tableResults[TABLE] = { data: row, error: null };

      await expect(salarySlipTemplateService.getDefault()).resolves.toEqual(row);
    });

    it('returns null when no default template exists', async () => {
      tableResults[TABLE] = { data: null, error: null };

      await expect(salarySlipTemplateService.getDefault()).resolves.toBeNull();
    });

    it('wraps database lookup failures in a ServiceError', async () => {
      const error = { message: 'permission denied for table', code: '42501' };
      tableResults[TABLE] = { data: null, error };

      const thrown = await salarySlipTemplateService.getDefault().then(() => null).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).cause).toBe(error);
    });
  });

  describe('saveDefaultColumns', () => {
    it('updates the existing default template when an id is provided', async () => {
      const updated = template({ selected_columns: ['name', 'netSalary'] });
      tableResults[TABLE] = { data: updated, error: null };

      await expect(salarySlipTemplateService.saveDefaultColumns('tpl-1', ['name', 'netSalary']))
        .resolves.toEqual(updated);
      expect(fromMock).toHaveBeenCalledTimes(1);
    });

    it('creates the first default template when none exists yet', async () => {
      const created = template({ id: 'tpl-new', selected_columns: ['netSalary'] });
      tableResults[TABLE] = { data: created, error: null };

      await expect(salarySlipTemplateService.saveDefaultColumns(undefined, ['netSalary']))
        .resolves.toEqual(created);
      expect(fromMock).toHaveBeenCalledTimes(1);
    });

    it('recovers and updates the concurrent default when first insert hits unique conflict 23505', async () => {
      const current = template({ id: 'tpl-concurrent' });
      const updated = { ...current, selected_columns: ['netSalary'] };
      tableQueues[TABLE] = [
        { data: null, error: { code: '23505', message: 'Default already exists' } },
        { data: current, error: null },
        { data: updated, error: null },
      ];

      await expect(salarySlipTemplateService.saveDefaultColumns(undefined, ['netSalary']))
        .resolves.toEqual(updated);
      expect(fromMock).toHaveBeenCalledTimes(3);
    });

    it('wraps non-conflict save errors in a ServiceError', async () => {
      tableResults[TABLE] = { data: null, error: { code: '42501', message: 'row level security' } };

      await expect(salarySlipTemplateService.saveDefaultColumns('tpl-1', ['name']))
        .rejects.toBeInstanceOf(ServiceError);
    });
  });
});
