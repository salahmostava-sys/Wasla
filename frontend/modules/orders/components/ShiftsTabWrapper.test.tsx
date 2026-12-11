import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { ShiftsTabWrapper } from './ShiftsTabWrapper';

const remote = vi.hoisted(() => ({
  getBaseEmployees: vi.fn(),
  getActiveApps: vi.fn(),
  getEmployeeAppAssignments: vi.fn(),
  getByMonth: vi.fn(),
  replaceMonthForApp: vi.fn(),
  bulkUpsert: vi.fn(),
}));

vi.mock('@services/orderService', () => ({ orderService: remote }));
vi.mock('@services/shiftService', () => ({ shiftService: remote }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: true } }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));
vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-11', setSelectedMonth: vi.fn() }),
}));
vi.mock('@modules/salaries/lib/payrollFreshness', () => ({ payrollMonthChanged: vi.fn() }));

describe('ShiftsTabWrapper', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
    remote.getBaseEmployees.mockResolvedValue([
      { id: 'e1', name: 'أحمد علي', salary_type: 'shift', status: 'active', sponsorship_status: null },
      { id: 'e2', name: 'سعيد محمد', salary_type: 'shift', status: 'active', sponsorship_status: null },
    ]);
    remote.getActiveApps.mockResolvedValue([
      { id: 'amz', name: 'أمازون', name_en: null, work_type: 'shift', track_hours: true, monthly_hours_target: 260, default_shift_hours: 10 },
      { id: 'noon', name: 'نون مينتس', name_en: null, work_type: 'shift', track_hours: false },
    ]);
    remote.getEmployeeAppAssignments.mockResolvedValue([
      { employee_id: 'e1', app_id: 'amz' },
      { employee_id: 'e2', app_id: 'noon' },
    ]);
    remote.getByMonth.mockResolvedValue([
      { employee_id: 'e1', app_id: 'amz', date: '2026-11-01', hours_worked: 9 },
      { employee_id: 'e2', app_id: 'noon', date: '2026-11-01', hours_worked: 1 },
    ]);
    remote.replaceMonthForApp.mockResolvedValue(undefined);
  });

  function renderWrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ShiftsTabWrapper /></QueryClientProvider>);
  }

  it('shows only the selected app\'s employees and shifts, and saves to that app', async () => {
    renderWrapper();
    expect(await screen.findByRole('button', { name: /^أحمد علي — يوم 1:/ })).toHaveTextContent('9');
    expect(screen.queryByRole('button', { name: /^سعيد محمد — يوم 1:/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /المنصة/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'نون مينتس' }));

    expect(await screen.findByRole('button', { name: /^سعيد محمد — يوم 1:/ })).toHaveTextContent('حاضر');
    expect(screen.queryByRole('button', { name: /^أحمد علي — يوم 1:/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(remote.replaceMonthForApp).toHaveBeenCalledTimes(1));
    const [year, month, appId, rows] = remote.replaceMonthForApp.mock.calls[0];
    expect([year, month, appId]).toEqual([2026, 11, 'noon']);
    expect(rows).toEqual([{ employee_id: 'e2', app_id: 'noon', date: '2026-11-01', hours_worked: 1, notes: undefined }]);
  });
});
