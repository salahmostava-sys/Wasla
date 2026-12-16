import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Employee } from './profile/employeeProfile.types';

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));
vi.mock('@shared/hooks/useSignedUrl', () => ({
  extractStoragePath: () => null,
  useSignedUrl: () => null,
}));
vi.mock('@services/employeeProfileService', () => ({
  employeeProfileService: {
    getWorkHistory: vi.fn(() => Promise.resolve({ days: [], missing: [] })),
    getRelatedData: vi.fn(() => Promise.resolve({ advances: [], salaries: [], employeeApps: [], dailyOrders: [] })),
    getVehicleAssignments: vi.fn(() => Promise.resolve([])),
    getRecentActivity: vi.fn(() => Promise.resolve([])),
  },
}));
vi.mock('./EmployeePerformanceTab', () => ({ EmployeePerformanceTab: () => null }));

import EmployeeProfile from './EmployeeProfile';
import { employeeProfileService } from '@services/employeeProfileService';

const employee: Employee = {
  id: 'employee-1',
  name: 'صلاح مصطفى',
  phone: '0597194940',
  status: 'active',
  salary_type: 'shift',
  base_salary: 3000,
};

describe('EmployeeProfile', () => {
  it('groups the profile into six tabs, without the placeholder attendance tab', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <EmployeeProfile employee={employee} onBack={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab').map((tab) => tab.textContent?.trim());
    expect(tabs).toEqual(['نظرة عامة', 'الأداء', 'المستحقات', 'الوثائق والتواريخ', 'المركبة', 'البيانات']);
  });

  it('loads the rider activity for the overview and opens a tab from a card', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <EmployeeProfile employee={employee} onBack={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(employeeProfileService.getRecentActivity).toHaveBeenCalledWith('employee-1'));
    fireEvent.click(within(screen.getByRole('region', { name: 'مستحقات الشهر' })).getByRole('button', { name: 'عرض الكل' }));
    expect(screen.getByRole('tab', { name: 'المستحقات' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('employee work history', () => {
  function renderProfile(reportDate: string | null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <EmployeeProfile employee={{ ...employee, sponsorship_status: 'absconded', probation_end_date: reportDate }} onBack={vi.fn()} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    return within(screen.getByRole('region', { name: 'أيام الدوام حسب الشهر' }));
  }

  it('shows the report date and expands the latest month from the last worked date', async () => {
    vi.mocked(employeeProfileService.getWorkHistory).mockResolvedValueOnce({
      days: [
        { date: '2026-03-12', sources: ['profileWorkAttendance', 'profileWorkOrders'] },
        { date: '2026-03-02', sources: ['profileWorkShifts'] },
        { date: '2026-02-25', sources: ['profileWorkOrders'] },
      ],
      missing: [],
    });
    const history = renderProfile('2026-03-15');
    expect(history.getByText('تاريخ بلاغ الهروب')).toBeVisible();
    expect(history.getByText('2026-03-15')).toBeVisible();
    fireEvent.click(await history.findByText('آخر يوم دوام'));
    expect(history.getByText('عدد الأيام · 2')).toBeVisible();
    expect(history.getByText('2026-03-02')).toBeVisible();
    expect(history.getByText('حضور · طلبات')).toBeVisible();
    fireEvent.click(history.getByText('فبراير 2026'));
    expect(history.getByText('2026-02-25')).toBeVisible();
  });

  it('does not invent missing report or work dates', async () => {
    const history = renderProfile(null);
    expect(history.getByText('التاريخ غير مسجل')).toBeVisible();
    expect(await history.findByText('لا توجد أيام دوام مسجلة')).toBeVisible();
  });
});
