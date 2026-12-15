import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    rpcMock: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock, rpc: rpcMock },
}));

const getCurrentUser = vi.fn();

vi.mock('@services/authService', () => ({
  authService: {
    getCurrentUser: (...args: unknown[]) => getCurrentUser(...args),
  },
}));

import { auditService } from './auditService';

describe('auditService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcMock.mockResolvedValue({ data: null, error: null });
    for (const k of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, k);
    getCurrentUser.mockResolvedValue({ id: 'user-1' });
  });

  it('logAdminAction routes through log_client_audit_event RPC when deployed', async () => {
    await expect(
      auditService.logAdminAction({ action: 'employees.update', table_name: 'employees', record_id: 'a1' }),
    ).resolves.toBeUndefined();

    expect(rpcMock).toHaveBeenCalledWith('log_client_audit_event', {
      p_action: 'employees.update',
      p_table_name: 'employees',
      p_record_id: null,
      p_meta: {},
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('logAdminAction swallows Supabase RPC errors (non-fatal audit)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    rpcMock.mockResolvedValueOnce({ data: null, error: new Error('rls denied') });

    await expect(auditService.logAdminAction({ action: 'delete' })).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledWith(
      '[warn] [auditService] logAdminAction failed (non-fatal)',
      expect.objectContaining({ message: 'rls denied' }),
    );
    warnSpy.mockRestore();
  });
});
