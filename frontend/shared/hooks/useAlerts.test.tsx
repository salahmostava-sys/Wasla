import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAlertRelevantChange, useAlerts, useOpenAlerts } from './useAlerts';
import { alertsService } from '@services/alertsService';
import { buildAlertsFromResponses } from '@shared/lib/alertsBuilder';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

const realtimeMocks = vi.hoisted(() => ({
  useRealtimePostgresChanges: vi.fn(),
}));

vi.mock('@shared/hooks/useRealtimePostgresChanges', () => ({
  REALTIME_TABLES_ALERTS: ['employees', 'vehicles', 'alerts'],
  useRealtimePostgresChanges: realtimeMocks.useRealtimePostgresChanges,
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, session: { access_token: 'tok' } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ userId: 'user-1', authReady: true, enabled: true }),
  authQueryUserId: (id: string) => id,
}));

const languageState = vi.hoisted(() => ({ lang: 'ar' as 'ar' | 'en' }));
vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ lang: languageState.lang }),
}));

vi.mock('@shared/hooks/useQueryErrorToast', () => ({
  useQueryErrorToast: vi.fn(),
}));

const settingsState = vi.hoisted(() => ({ loading: false }));
vi.mock('@app/providers/SystemSettingsContext', () => ({
  useSystemSettings: () => ({ settings: { iqama_alert_days: 90 }, loading: settingsState.loading }),
}));

vi.mock('@shared/hooks/useMonthlyActiveEmployeeIds', () => ({
  useMonthlyActiveEmployeeIds: () => ({ data: { employeeIds: new Set(['emp-1']), orderEmployeeIds: new Set(['emp-1']) } }),
}));

vi.mock('@services/alertsService', () => ({
  alertsService: {
    fetchSummary: vi.fn(),
    fetchAlertsDataWithTimeout: vi.fn(),
  },
}));

vi.mock('@shared/lib/alertsBuilder', () => ({
  buildAlertsFromResponses: vi.fn(),
}));

describe('useAlerts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    languageState.lang = 'ar';
    settingsState.loading = false;
  });

  it('rebuilds the alerts when the language changes, since their text is translated at build time', async () => {
    const emptyResponses = Array.from({ length: 8 }, () => ({ data: [], error: null }));
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue(
      emptyResponses as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>,
    );
    vi.mocked(buildAlertsFromResponses).mockReturnValue([]);

    const { result, rerender } = renderHook(() => useAlerts(), { wrapper: createQueryClientWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(buildAlertsFromResponses).toHaveBeenCalledTimes(1);

    languageState.lang = 'en';
    act(() => { rerender(); });

    await waitFor(() => expect(buildAlertsFromResponses).toHaveBeenCalledTimes(2));
  });

  it('returns alerts built from fetched responses', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue([
      { data: [{ id: 'emp-1', name: 'A', residency_expiry: '2026-01-10', probation_end_date: null }], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ] as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>);
    vi.mocked(buildAlertsFromResponses).mockReturnValue([
      {
        id: 'res-emp-1',
        type: 'residency',
        entityName: 'A',
        dueDate: '2026-01-10',
        daysLeft: 5,
        severity: 'urgent',
        resolved: false,
      },
    ]);

    const { result } = renderHook(() => useAlerts(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.id).toBe('res-emp-1');
    expect(alertsService.fetchAlertsDataWithTimeout).toHaveBeenCalledOnce();
    expect(buildAlertsFromResponses).toHaveBeenCalledOnce();
  });

  it('extends the fetch horizon when the alerts page requests a later due-date filter', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue([
      { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null },
      { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null },
    ] as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>);
    vi.mocked(buildAlertsFromResponses).mockReturnValue([]);

    const farFutureDate = '2030-01-01';
    const { result } = renderHook(() => useAlerts({ minHorizonDate: farFutureDate }), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(alertsService.fetchAlertsDataWithTimeout).toHaveBeenCalledWith(farFutureDate, expect.any(Number));
  });

  it('keeps the default settings-based horizon when the requested due date is closer than it', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue([
      { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null },
      { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null },
    ] as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>);
    vi.mocked(buildAlertsFromResponses).mockReturnValue([]);

    const nearDate = '2000-01-01';
    const { result } = renderHook(() => useAlerts({ minHorizonDate: nearDate }), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [calledHorizon] = vi.mocked(alertsService.fetchAlertsDataWithTimeout).mock.calls[0];
    expect(calledHorizon > nearDate).toBe(true);
  });

  it('returns error when alerts service fails', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockRejectedValue(new Error('timeout'));

    const { result } = renderHook(() => useAlerts(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 6000 });
    expect((result.current.error as Error | null)?.message).toContain('timeout');
  });

  it('waits for the system settings before fetching, so the horizon key is fetched once', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue(
      Array.from({ length: 8 }, () => ({ data: [], error: null })) as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>,
    );
    vi.mocked(buildAlertsFromResponses).mockReturnValue([]);
    settingsState.loading = true;

    const { result, rerender } = renderHook(() => useAlerts(), { wrapper: createQueryClientWrapper() });
    await act(async () => { await Promise.resolve(); });
    expect(alertsService.fetchAlertsDataWithTimeout).not.toHaveBeenCalled();

    settingsState.loading = false;
    act(() => { rerender(); });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(alertsService.fetchAlertsDataWithTimeout).toHaveBeenCalledOnce();
  });

  it('subscribes the bell to the alert sources and filters out events that cannot change them', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue(
      Array.from({ length: 8 }, () => ({ data: [], error: null })) as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>,
    );
    vi.mocked(buildAlertsFromResponses).mockReturnValue([]);

    const { result } = renderHook(() => useOpenAlerts(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(realtimeMocks.useRealtimePostgresChanges).toHaveBeenCalledWith(
      'alerts-global-user-1',
      ['employees', 'vehicles', 'alerts'],
      expect.any(Function),
      { shouldHandle: isAlertRelevantChange },
    );
  });

  it('counts open alerts exactly like the alerts page: no resolved, no snoozed-until-later', async () => {
    vi.mocked(alertsService.fetchAlertsDataWithTimeout).mockResolvedValue(
      Array.from({ length: 8 }, () => ({ data: [], error: null })) as unknown as Awaited<ReturnType<typeof alertsService.fetchAlertsDataWithTimeout>>,
    );
    const base = { type: 'residency', entityName: 'A', dueDate: '2026-01-10', daysLeft: -5, severity: 'urgent' as const };
    vi.mocked(buildAlertsFromResponses).mockReturnValue([
      { ...base, id: 'open', resolved: false },
      { ...base, id: 'resolved', resolved: true },
      { ...base, id: 'snoozed-later', resolved: false, workflowStatus: 'snoozed', snoozedUntil: '2999-01-01' },
      { ...base, id: 'snooze-over', resolved: false, workflowStatus: 'open', snoozedUntil: null },
    ]);

    const { result } = renderHook(() => useOpenAlerts(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.openAlerts.map((a) => a.id)).toEqual(['open', 'snooze-over']);
    expect(alertsService.fetchSummary).not.toHaveBeenCalled();
  });
});

describe('isAlertRelevantChange', () => {
  const change = (table: string, eventType: string, row: Record<string, unknown> = {}) => ({ table, eventType, new: row, old: {} });

  it('always handles updates and deletes, whose payload has no previous row to judge', () => {
    expect(isAlertRelevantChange(change('apps', 'UPDATE', { name: 'Jahez' }))).toBe(true);
    expect(isAlertRelevantChange(change('employees', 'UPDATE', { status: 'inactive' }))).toBe(true);
    expect(isAlertRelevantChange(change('vehicles', 'DELETE'))).toBe(true);
  });

  it('skips inserted rows the alerts read model never returns', () => {
    expect(isAlertRelevantChange(change('apps', 'INSERT', { name: 'New app' }))).toBe(false);
    expect(isAlertRelevantChange(change('employees', 'INSERT', { status: 'inactive', residency_expiry: '2026-01-01' }))).toBe(false);
    expect(isAlertRelevantChange(change('employees', 'INSERT', { status: 'active', residency_expiry: null }))).toBe(false);
    expect(isAlertRelevantChange(change('vehicles', 'INSERT', { status: 'retired' }))).toBe(false);
  });

  it('handles inserted rows that can raise an alert', () => {
    expect(isAlertRelevantChange(change('employees', 'INSERT', { status: 'active', license_expiry: '2026-01-01' }))).toBe(true);
    expect(isAlertRelevantChange(change('vehicles', 'INSERT', { status: 'rental' }))).toBe(true);
    expect(isAlertRelevantChange(change('alerts', 'INSERT', { type: 'custom' }))).toBe(true);
  });
});
