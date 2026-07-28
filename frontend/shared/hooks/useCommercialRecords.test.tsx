import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { commercialRecordService } from '@services/commercialRecordService';
import { commercialRecordsQueryKey, useCommercialRecords } from './useCommercialRecords';

vi.mock('@services/commercialRecordService', () => ({
  commercialRecordService: {
    listCatalog: vi.fn(),
  },
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user-123' }, session: { access_token: 'tok' } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ userId: 'test-user-123', authReady: true }),
  authQueryUserId: (id: string) => id,
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useCommercialRecords hook', () => {
  it('generates query key with user id', () => {
    expect(commercialRecordsQueryKey('user-1')).toEqual(['commercial-records', 'user-1']);
  });

  it('extracts record names and tableAvailable status', async () => {
    const mockCatalog = {
      tableAvailable: true,
      records: [
        { id: 'cr-1', name: 'الفرع الرئيسي - الرياض' },
        { id: 'cr-2', name: 'فرع جدة' },
      ],
    };
    vi.mocked(commercialRecordService.listCatalog).mockResolvedValue(mockCatalog as never);

    const { result } = renderHook(() => useCommercialRecords(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.tableAvailable).toBe(true);
    expect(result.current.records).toEqual(mockCatalog.records);
    expect(result.current.recordNames).toEqual(['الفرع الرئيسي - الرياض', 'فرع جدة']);
  });
});
