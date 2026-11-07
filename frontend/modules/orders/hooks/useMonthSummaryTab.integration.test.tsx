/**
 * INTEGRATION — the orders month-summary hook against React Query.
 *
 * Real hook, real visibility filter, real query wiring. Only the outer edges are
 * mocked: the Supabase-backed order services, the auth gate, permissions and the
 * temporal month. The month's order activity is derived from the month rows.
 *
 * What this pins down: marking a rider's escape (هروب) mid-month must not strip
 * their row out of the orders month they still have orders in. That used to
 * happen inside this hook, so the assertion belongs here rather than only on the
 * predicate underneath it.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_edit: true } }),
}));

vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-05', setSelectedMonth: vi.fn() }),
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const getBase = vi.fn();
const getMonthRaw = vi.fn();
const getAppTargets = vi.fn();
const getMonthLockStatus = vi.fn();

vi.mock('@services/orderService', () => ({
  orderService: {
    getMonthRaw: (year: number, month: number) => getMonthRaw(year, month),
    getAppTargets: (monthKey: string) => getAppTargets(monthKey),
    getMonthLockStatus: (monthKey: string) => getMonthLockStatus(monthKey),
    upsertAppTarget: vi.fn(),
  },
}));

vi.mock('@services/ordersSpreadsheetService', () => ({
  ordersSpreadsheetService: { getBase: (monthKey: string) => getBase(monthKey) },
}));

import { useMonthSummaryTab } from './useMonthSummaryTab';
import { useSpreadsheetQueries } from './useSpreadsheetQueries';

const ROSTER = [
  { id: 'active-rider', name: 'مندوب نشط', status: 'active', sponsorship_status: 'active' },
  {
    id: 'escaped-rider',
    name: 'مندوب هارب',
    status: 'ended',
    sponsorship_status: 'absconded',
    probation_end_date: '2026-05-14',
  },
  {
    id: 'escaped-last-month',
    name: 'هارب الشهر الماضي',
    status: 'ended',
    sponsorship_status: 'absconded',
    probation_end_date: '2026-04-02',
  },
];

const renderSummary = () =>
  renderHook(() => useMonthSummaryTab(), { wrapper: createQueryClientWrapper() });

beforeEach(() => {
  vi.clearAllMocks();
  getBase.mockResolvedValue({
    employees: ROSTER,
    apps: [{ id: 'app-keeta', name: 'Keeta', work_type: 'orders' }],
    employeeApps: [],
  });
  // 376 orders on day 12 — before the escape date, which is the whole point.
  getMonthRaw.mockResolvedValue([
    { employee_id: 'escaped-rider', app_id: 'app-keeta', date: '2026-05-12', orders_count: 376 },
    { employee_id: 'active-rider', app_id: 'app-keeta', date: '2026-05-12', orders_count: 100 },
  ]);
  getAppTargets.mockResolvedValue([]);
  getMonthLockStatus.mockResolvedValue({ locked: false });
});

describe('INTEGRATION: useMonthSummaryTab keeps mid-month escapes that have orders', () => {
  it('lists the escaped rider alongside the active one', async () => {
    const { result } = renderSummary();

    await waitFor(() => expect(result.current.employees).toHaveLength(2));

    expect(result.current.employees.map((e) => e.id)).toEqual(['active-rider', 'escaped-rider']);
  });

  it('drops the rider who escaped in an earlier month with no orders here', async () => {
    const { result } = renderSummary();

    await waitFor(() => expect(result.current.employees.length).toBeGreaterThan(0));

    expect(result.current.employees.map((e) => e.id)).not.toContain('escaped-last-month');
  });

  it('reports the escaped rider orders in the month totals', async () => {
    const { result } = renderSummary();

    await waitFor(() => expect(result.current.empTotal('escaped-rider')).toBe(376));

    // Without the row, those orders would vanish from the summary entirely.
    expect(result.current.empTotal('active-rider')).toBe(100);
  });

  it('hides the escaped rider once they have no orders in the month', async () => {
    getMonthRaw.mockResolvedValue([
      { employee_id: 'active-rider', app_id: 'app-keeta', date: '2026-05-12', orders_count: 100 },
    ]);

    const { result } = renderSummary();

    await waitFor(() => expect(result.current.employees).toHaveLength(1));

    expect(result.current.employees.map((e) => e.id)).toEqual(['active-rider']);
  });
});

describe('INTEGRATION: summary and grid share one month cache', () => {
  it('loads the month rows, base data, lock and targets once for both tabs', async () => {
    const { result } = renderHook(
      () => ({ summary: useMonthSummaryTab(), grid: useSpreadsheetQueries('user-1', true, 2026, 5) }),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => expect(result.current.grid.loading).toBe(false));
    await waitFor(() => expect(result.current.summary.employees).toHaveLength(2));

    expect(result.current.grid.employees.map((e) => e.id)).toEqual(['active-rider', 'escaped-rider']);
    expect(getMonthRaw).toHaveBeenCalledTimes(1);
    expect(getBase).toHaveBeenCalledTimes(1);
    expect(getMonthLockStatus).toHaveBeenCalledTimes(1);
  });
});
