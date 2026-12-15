import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    rpcMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import { alertsService } from './alertsService';

describe('alertsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, k);
  });

  it('maps the lightweight alert summary', async () => {
    rpcMock.mockResolvedValue({
      data: { unresolved_count: 14, urgent_count: 4 },
      error: null,
    });

    await expect(alertsService.fetchSummary('2026-10-01', '2026-07-21')).resolves.toEqual({
      unresolvedCount: 14,
      urgentCount: 4,
    });
  });

  it('loads all alert page data through one RPC request', async () => {
    rpcMock.mockResolvedValue({
      data: {
        employees: [{ id: 'employee-1', name: 'A' }],
        vehicles: [{ id: 'vehicle-1', plate_number: 'ABC' }],
        platform_accounts: [{ id: 'account-1', account_username: 'rider' }],
        alerts: [{ id: 'alert-1', type: 'residency' }],
        commercial_records: [{ name: 'Company' }],
        rental_vehicles: [{ id: 'vehicle-2', status: 'rental' }],
        leave_returns: [{ id: 'leave-1', employee_name: 'R' }],
      },
      error: null,
    });

    const result = await alertsService.fetchAlertsDataWithTimeout('2026-10-01', 45_000);

    expect(rpcMock).toHaveBeenCalledOnce();
    expect(rpcMock).toHaveBeenCalledWith('alerts_page_data_rpc', {
      p_expiry_horizon: '2026-10-01',
    });
    expect(fromMock).not.toHaveBeenCalled();
    expect(result.map((response) => response.data)).toEqual([
      [{ id: 'employee-1', name: 'A' }],
      [{ id: 'vehicle-1', plate_number: 'ABC' }],
      [{ id: 'account-1', account_username: 'rider' }],
      [{ id: 'alert-1', type: 'residency' }],
      [],
      [],
      [{ name: 'Company' }],
      [{ id: 'vehicle-2', status: 'rental' }],
      [{ id: 'leave-1', employee_name: 'R' }],
    ]);
  });

  it('keeps the original due date when snoozing a workflow', async () => {
    const upsertMock = vi.fn().mockReturnValue({
      select: () => ({
        maybeSingle: () => Promise.resolve({ data: { id: 'workflow-1' }, error: null }),
      }),
    });
    fromMock.mockReturnValueOnce({ upsert: upsertMock } as ReturnType<typeof createQueryBuilder>);

    await alertsService.saveWorkflow(
      {
        sourceKey: 'res-employee-1',
        type: 'residency',
        entityId: 'employee-1',
        entityType: 'employee',
        message: 'إقامة موظف',
        dueDate: '2026-07-10',
      },
      {
        status: 'snoozed',
        assignedTo: null,
        estimatedCost: 2_400,
        resolutionNote: null,
        dueDate: '2026-07-25',
        actorId: 'user-1',
      },
    );

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        due_date: '2026-07-10',
        snoozed_until: '2026-07-25',
      }),
      { onConflict: 'source_key' },
    );
  });
});
