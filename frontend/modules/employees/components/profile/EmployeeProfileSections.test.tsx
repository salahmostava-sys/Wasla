import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmployeeBasicDetails } from './EmployeeBasicDetails';
import { EmployeeDocuments } from './EmployeeDocuments';
import type { Employee } from './employeeProfile.types';

const employee: Employee = {
  id: 'employee-1',
  name: 'أحمد محمد',
  phone: '0500000000',
  national_id: '1234567890',
  nationality: 'مصري',
  residency_expiry: '2030-01-01',
  health_insurance_expiry: '2030-02-01',
  license_expiry: '2030-03-01',
  license_status: 'has_license',
  status: 'active',
  salary_type: 'shift',
  base_salary: 3000,
};

function renderWithQueryClient(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('employee profile domain sections', () => {
  it('renders basic identity data and exposes nationality editing from its own section', () => {
    renderWithQueryClient(<EmployeeBasicDetails employee={employee} />);

    expect(screen.getByRole('region', { name: 'البيانات الأساسية' })).toBeInTheDocument();
    expect(screen.getByText('1234567890')).toHaveClass('font-mono');

    fireEvent.click(screen.getByRole('button', { name: 'مصري' }));
    expect(screen.getByRole('listbox', { name: 'الجنسية' })).toBeInTheDocument();
  });

  it('groups license state and expiry dates under documents', () => {
    renderWithQueryClient(<EmployeeDocuments employee={employee} />);

    expect(screen.getByRole('region', { name: 'الوثائق والملفات' })).toBeInTheDocument();
    expect(screen.getByText('لديه رخصة')).toBeInTheDocument();
    expect(screen.getByText('2030-01-01')).toHaveClass('font-mono');
    expect(screen.getByText('2030-02-01')).toBeInTheDocument();
    expect(screen.getByText('2030-03-01')).toBeInTheDocument();
  });
});
