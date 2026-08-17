import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import MonthlyRecord from './MonthlyRecord';

const attendanceServiceMocks = vi.hoisted(() => ({
  getMonthlyEmployeesAndAttendance: vi.fn(),
}));

vi.mock('@services/attendanceService', () => ({
  default: attendanceServiceMocks,
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: true, lang: 'ar' }),
}));

const renderMonthlyRecord = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MonthlyRecord
        selectedMonth={7}
        selectedYear={2026}
        canEdit={true}
        toolbarActions={<button type="button">طلبات الحضور التجريبية</button>}
      />
    </QueryClientProvider>,
  );
};

describe('MonthlyRecord toolbar actions', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    attendanceServiceMocks.getMonthlyEmployeesAndAttendance.mockReset();
  });

  it('keeps the request button visible while monthly data is loading', () => {
    attendanceServiceMocks.getMonthlyEmployeesAndAttendance.mockReturnValue(new Promise(() => undefined));

    renderMonthlyRecord();

    expect(screen.getByRole('button', { name: 'طلبات الحضور التجريبية' })).toBeInTheDocument();
  });

  it('keeps the request button visible when the month has no employee rows', async () => {
    attendanceServiceMocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: [],
      attendanceRows: [],
      apps: [],
      employeeApps: [],
    });

    renderMonthlyRecord();

    expect(await screen.findByText('لا توجد بيانات لهذا الشهر')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'طلبات الحضور التجريبية' })).toBeInTheDocument();
  });

  it('keeps the request button visible beside monthly controls when data is available', async () => {
    attendanceServiceMocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: [{ id: 'employee-1', name: 'أحمد محمد' }],
      attendanceRows: [],
      apps: [],
      employeeApps: [],
    });

    renderMonthlyRecord();

    expect(await screen.findByText('أحمد محمد')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'طلبات الحضور التجريبية' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('bulkAttendance') })).toBeInTheDocument();
  });
});
