/**
 * INTEGRATION — the orders month-summary hook against React Query.
 *
 * Real hook, real visibility filter, real query wiring. Only the outer edges are
 * mocked: the Supabase-backed orderService, the auth gate, permissions, the
 * temporal month, and the monthly-activity query.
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

const getBaseEmployees = vi.fn();
const getActiveApps = vi.fn();
const getMonthRaw = vi.fn();
const getAppTargets = vi.fn();
const getMonthLockStatus = vi.fn();

vi.mock('@services/orderService', () => ({
  orderService: {
    getBaseEmployees: () => getBaseEmployees(),
    getActiveApps: () => getActiveApps(),
    getMonthRaw: (year: number, month: number) => getMonthRaw(year, month),
    getAppTargets: (monthKey: string) => getAppTargets(monthKey),
    getMonthLockStatus: (monthKey: string) => getMonthLockStatus(monthKey),
    upsertAppTarget: vi.fn(),
  },
}));

const ordersActivity = vi.fn<() => Set<string>>();

vi.mock('@shared/hooks/useMonthlyActiveEmployeeIds', () => ({
  useMonthlyActiveEmployeeIds: () => ({
    data: {
      monthKey: '2026-05',
      employeeIds: ordersActivity(),
      orderEmployeeIds: ordersActivity(),
    },
  }),
}));

import { useMonthSummaryTab } from './useMonthSummaryTab';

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
  getBaseEmployees.mockResolvedValue(ROSTER);
  getActiveApps.mockResolvedValue([{ id: 'app-keeta', name: 'Keeta', work_type: 'orders' }]);
  // 376 orders on day 12 — before the escape date, which is the whole point.
  getMonthRaw.mockResolvedValue([
    { employee_id: 'escaped-rider', app_id: 'app-keeta', date: '2026-05-12', orders_count: 376 },
    { employee_id: 'active-rider', app_id: 'app-keeta', date: '2026-05-12', orders_count: 100 },
  ]);
  getAppTargets.mockResolvedValue([]);
  getMonthLockStatus.mockResolvedValue({ locked: false });
  ordersActivity.mockReturnValue(new Set(['active-rider', 'escaped-rider']));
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
    ordersActivity.mockReturnValue(new Set(['active-rider']));

    const { result } = renderSummary();

    await waitFor(() => expect(result.current.employees).toHaveLength(1));

    expect(result.current.employees.map((e) => e.id)).toEqual(['active-rider']);
  });
});
