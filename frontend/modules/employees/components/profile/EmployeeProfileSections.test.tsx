import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmployeeAdvancesSection } from './EmployeeAdvancesSection';
import { EmployeeAppsSection } from './EmployeeAppsSection';
import { EmployeeOrdersSection } from './EmployeeOrdersSection';
import { EmployeeSalaryHistorySection } from './EmployeeSalaryHistorySection';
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
  it('renders basic identity data and exposes the nationality edit affordance', () => {
    renderWithQueryClient(<EmployeeBasicDetails employee={employee} />);

    expect(screen.getByRole('region', { name: 'البيانات الأساسية' })).toBeInTheDocument();
    expect(screen.getByText('1234567890')).toHaveClass('font-mono');

    expect(screen.getByRole('button', { name: 'مصري' })).toBeInTheDocument();
  });

  it('groups license state and expiry dates under documents', () => {
    renderWithQueryClient(<EmployeeDocuments employee={employee} />);

    expect(screen.getByRole('region', { name: 'الوثائق والملفات' })).toBeInTheDocument();
    expect(screen.getByText('لديه رخصة')).toBeInTheDocument();
    expect(screen.getByText('2030-01-01')).toHaveClass('font-mono');
    expect(screen.getByText('2030-02-01')).toBeInTheDocument();
    expect(screen.getByText('2030-03-01')).toBeInTheDocument();
  });

  it('renders linked app identity and account status', () => {
    renderWithQueryClient(
      <EmployeeAppsSection
        loading={false}
        employeeApps={[
          {
            id: 'employee-app-1',
            app_id: 'app-1',
            status: 'active',
            username: 'driver_42',
            apps: { name: 'وصلني' },
          },
        ]}
      />,
    );

    expect(screen.getByRole('region', { name: 'التطبيقات المرتبطة' })).toBeInTheDocument();
    expect(screen.getByText('driver_42')).toHaveClass('font-mono');
    expect(screen.getByText('نشط')).toBeInTheDocument();
  });

  it('reveals the latest installment details when an advance is expanded', () => {
    renderWithQueryClient(
      <EmployeeAdvancesSection
        loading={false}
        advances={[
          {
            id: 'advance-1',
            amount: 1200,
            monthly_amount: 400,
            disbursement_date: '2026-06-01',
            first_deduction_month: '2026-07',
            status: 'active',
            advance_installments: [
              {
                id: 'installment-1',
                month_year: '2026-07',
                amount: 400,
                status: 'deducted',
                deducted_at: '2026-07-30T10:00:00Z',
              },
            ],
          },
        ]}
      />,
    );

    const advanceButton = screen.getByRole('button', { expanded: false });
    fireEvent.click(advanceButton);

    expect(advanceButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: /أقساط سلفة/ })).toBeInTheDocument();
    expect(screen.getByText('2026-07')).toHaveClass('font-mono');
    expect(screen.getByText('مخصوم')).toBeInTheDocument();
  });

  it('summarizes salary deductions and approval state from monthly records', () => {
    renderWithQueryClient(
      <EmployeeSalaryHistorySection
        employee={employee}
        loading={false}
        salaries={[
          {
            id: 'salary-1',
            month_year: '2026-07',
            base_salary: 3000,
            allowances: 200,
            attendance_deduction: 50,
            advance_deduction: 400,
            external_deduction: 25,
            manual_deduction: 25,
            net_salary: 2700,
            is_approved: true,
          },
        ]}
      />,
    );

    expect(screen.getByRole('region', { name: 'سجل الرواتب الشهرية' })).toBeInTheDocument();
    expect(screen.getByText('يوليو 2026')).toBeInTheDocument();
    expect(screen.getAllByText('-500.00 ر.س')).toHaveLength(2);
    expect(screen.getByText('معتمد')).toBeInTheDocument();
  });

  it('groups daily orders by month and reveals their dated details', () => {
    renderWithQueryClient(
      <EmployeeOrdersSection
        loading={false}
        dailyOrders={[
          {
            id: 'order-1',
            date: '2026-07-02',
            orders_count: 12,
            app_id: 'app-1',
            apps: { name: 'وصلني', brand_color: '#2563eb' },
          },
          {
            id: 'order-2',
            date: '2026-07-01',
            orders_count: 8,
            app_id: 'app-1',
            apps: { name: 'وصلني', brand_color: '#2563eb' },
          },
        ]}
      />,
    );

    const monthButton = screen.getByRole('button', { expanded: false });
    expect(monthButton).toHaveTextContent('وصلني: 20');
    fireEvent.click(monthButton);

    expect(screen.getByRole('region', { name: 'تفاصيل طلبات يوليو 2026' })).toBeInTheDocument();
    expect(screen.getByText('2026-07-02')).toHaveClass('font-mono');
    expect(screen.getByText('إجمالي يوليو 2026')).toBeInTheDocument();
  });
});
