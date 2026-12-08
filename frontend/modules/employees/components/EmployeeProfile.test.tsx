import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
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
    getRelatedData: vi.fn(async () => ({ advances: [], salaries: [], employeeApps: [], dailyOrders: [] })),
    getVehicleAssignments: vi.fn(async () => []),
    getRecentActivity: vi.fn(async () => []),
  },
}));
vi.mock('./EmployeePerformanceTab', () => ({ EmployeePerformanceTab: () => null }));

import EmployeeProfile from './EmployeeProfile';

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
});
