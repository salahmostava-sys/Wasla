import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { useQueryMock, useRealtimeMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn((_options: Record<string, unknown>) => ({
    data: null,
    error: null,
    isError: false,
    isFetching: false,
    isLoading: false,
    refetch: vi.fn(),
  })),
  useRealtimeMock: vi.fn((
    _channelName: string,
    _tables: readonly string[],
    _onEvent: (change: unknown) => void,
    _options: { shouldHandle: (change: { table: string; eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }) => boolean },
  ) => undefined),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: useQueryMock,
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => ({ selectedMonth: '2026-09' }) }));
vi.mock('@app/providers/SystemSettingsContext', () => ({ useSystemSettings: () => ({ projectName: 'Wasla' }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
  authQueryUserId: (id: string) => id,
}));
vi.mock('@shared/hooks/useRealtimePostgresChanges', () => ({
  REALTIME_TABLES_DASHBOARD: ['employees', 'apps', 'app_targets'],
  useRealtimePostgresChanges: useRealtimeMock,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@modules/dashboard/components/DashboardPerformanceHeader', () => ({ DashboardPerformanceHeader: () => null }));
vi.mock('@modules/dashboard/components/DashboardPerformanceOverviewTab', () => ({ DashboardPerformanceOverviewTab: () => null }));
vi.mock('@modules/dashboard/components/DashboardRiderProfileModal', () => ({ DashboardRiderProfileModal: () => null }));

import DashboardPerformancePage from './DashboardPerformancePage';

describe('DashboardPerformancePage request refresh strategy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses month-scoped realtime invalidation without interval polling', () => {
    render(<DashboardPerformancePage />);

    expect(useQueryMock).toHaveBeenCalledOnce();
    expect(useQueryMock.mock.calls[0][0]).not.toHaveProperty('refetchInterval');

    const [, tables, , options] = useRealtimeMock.mock.calls[0];
    expect(tables).toEqual(expect.arrayContaining(['daily_orders', 'employee_targets']));
    expect(options.shouldHandle({
      table: 'daily_orders',
      eventType: 'UPDATE',
      new: { date: '2026-08-31' },
      old: {},
    })).toBe(false);
  });
});
