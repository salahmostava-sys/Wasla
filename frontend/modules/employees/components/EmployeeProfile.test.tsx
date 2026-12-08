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
