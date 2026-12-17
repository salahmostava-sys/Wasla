import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import LeavesPage from './LeavesPage';

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(() => Promise.resolve([])),
  onCreated: undefined as undefined | (() => void),
}));

vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => ({ selectedMonth: '2026-12' }) }));
vi.mock('@services/attendanceService', () => ({ default: { getAttendanceStatusRange: () => Promise.resolve([{ status: 'leave' }]) } }));
vi.mock('@services/leaveService', () => ({ leaveService: { getRequests: () => Promise.resolve([{ created_at: "2026-11-30T22:00:00Z" }]), getLeaveTypes: () => Promise.resolve([]) } }));
vi.mock('@modules/leaves/hooks/useLeaveAbsence', () => ({
  useLeaveAbsence: () => ({
    requests: [], summary: { awayNow: 0, late: 0, returningSoon: 0, travellingAbroad: 0 },
    followUps: [], hintsByRequest: new Map(), today: '2026-12-08',
    loading: false, error: null, refetch: () => Promise.resolve(),
  }),
  useInvalidateAbsence: () => () => Promise.resolve(),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, authReady: true, userId: 'u1', authLoading: false }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_view: true } }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: false }) }));
vi.mock('@modules/leaves/hooks/useLeaveBalances', () => ({
  useLeaveBalances: () => ({
    balances: [], lowBalanceCount: 4, policy: null,
    loading: false, error: null, search: '', setSearch: vi.fn(),
    permissions: { can_view: true, can_edit: true, can_approve: true },
    refetch: mocks.refetch,
  }),
}));
vi.mock('@modules/leaves/components/LeaveRequestDialog', () => ({
  LeaveRequestDialog: ({ onCreated }: { onCreated: () => void }) => {
    mocks.onCreated = onCreated;
    return null;
  },
}));
vi.mock('@modules/leaves/components/LeaveBalanceTable', () => ({ LeaveBalanceTable: () => null }));
vi.mock('@modules/leaves/components/LeaveLedgerDrawer', () => ({ LeaveLedgerDrawer: () => null }));
vi.mock('@modules/leaves/components/OpeningBalanceImport', () => ({ OpeningBalanceImport: () => null }));
vi.mock('@modules/leaves/components/LeaveRequestsTable', () => ({ LeaveRequestsTable: () => null }));
vi.mock('@modules/leaves/components/LeaveSettlementDialog', () => ({ LeaveSettlementDialog: () => null }));

describe('LeavesPage', () => {
  beforeEach(() => {
    mocks.refetch.mockClear();
    mocks.onCreated = undefined;
  });

  it('invalidates the user-scoped requests cache after a request is created', () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter><LeavesPage /></MemoryRouter>
      </QueryClientProvider>,
    );

    act(() => mocks.onCreated?.());

    expect(mocks.refetch).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leaveQueryKeys.requests('u1') });
    expect(leaveQueryKeys.requests('u1')).toEqual(['leaves', 'u1', 'requests']);
  });
});
