import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { SalaryTable } from './SalaryTable';
import { buildSalaryTableColumns, customSalaryColumnId } from '../lib/salaryTableColumns';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getVirtualItems: () => [{ index: 0, start: 0, end: 47 }],
    getTotalSize: () => 47,
  }),
}));

const salaryRow: SalaryRow = {
  id: 'row-1',
  dbId: null,
  dbVersion: null,
  employeeId: 'employee-1',
  employeeName: 'Employee One',
  jobTitle: 'Driver',
  nationalId: '1234567890',
  city: 'Riyadh',
  cityKey: null,
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash',
  registeredApps: [],
  platformOrders: {},
  platformSalaries: {},
  platformMetrics: {},
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customDeductions: {},
  customAdditions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'pending',
  preferredLanguage: 'en',
  phone: null,
  workDays: 0,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  engineBaseSalary: 0,
};

describe('SalaryTable virtualization contract', () => {
  it('uses the measured runtime row height for virtual rows', () => {
    render(
      <SalaryTable
        loadingData={false}
        rows={[salaryRow]}
        filtered={[salaryRow]}
        computeRow={() => ({
          totalPlatformSalary: 0,
          totalAdditions: 0,
          totalWithSalary: 0,
          totalDeductions: 0,
          netSalary: 0,
          remaining: 0,
        })}
        platforms={[]}
        platformColors={{}}
        appCustomColumns={{}}
        empPlatformScheme={{}}
        sortField={null}
        sortDir="asc"
        handleSort={vi.fn()}
        updateRow={vi.fn()}
        updatePlatformOrders={vi.fn()}
        approveRow={vi.fn()}
        unapproveRow={vi.fn()}
        pendingRowOperations={{}}
        approveAllPending={false}
        markAsPaid={vi.fn()}
        editingCell={null}
        setEditingCell={vi.fn()}
        setPayslipRow={vi.fn()}
        telegramDeliveryStatusByEmployee={{}}
        persistEmployeePaymentMethod={vi.fn()}
        employeeFieldSaving={null}
        openEmployeeDetail={vi.fn()}
        canApprove={false}
        canPay={false}
        isRTL={false}
      />,
    );

    expect(screen.getByRole('row', { name: /Employee One/ })).toHaveStyle({ height: '47px' });
  });

  it('hides an addition and deduction cell without changing computed salary totals', () => {
    const computeRow = vi.fn(() => ({
      totalPlatformSalary: 1000,
      totalAdditions: 250,
      totalWithSalary: 1250,
      totalDeductions: 100,
      netSalary: 1150,
      remaining: 1150,
    }));
    const row = {
      ...salaryRow,
      customAdditions: { 'Jahez___bonus': 250 },
      customDeductions: { 'Jahez___uniform': 100 },
    };
    const salaryRows = [row];
    const appCustomColumns = {
      Jahez: [
        { key: 'bonus', label: 'Bonus', column_type: 'bonus' as const },
        { key: 'uniform', label: 'Uniform', column_type: 'deduction' as const },
      ],
    };
    const columns = buildSalaryTableColumns(['Jahez'], appCustomColumns);
    const visibleColumnIds = new Set(columns.map((column) => column.id));
    visibleColumnIds.delete(customSalaryColumnId('Jahez___bonus'));
    visibleColumnIds.delete(customSalaryColumnId('Jahez___uniform'));

    const table = (columnsToShow: ReadonlySet<string>) => (
      <SalaryTable
        loadingData={false}
        rows={salaryRows}
        filtered={salaryRows}
        computeRow={computeRow}
        platforms={['Jahez']}
        platformColors={{ Jahez: { header: '#fff', headerText: '#111', cellBg: '#fff', valueColor: '#111', focusBorder: '#111' } }}
        appCustomColumns={appCustomColumns}
        columnDefinitions={columns}
        visibleColumnIds={columnsToShow}
        empPlatformScheme={{}}
        sortField={null}
        sortDir={null}
        handleSort={vi.fn()}
        updateRow={vi.fn()}
        updatePlatformOrders={vi.fn()}
        approveRow={vi.fn()}
        unapproveRow={vi.fn()}
        pendingRowOperations={{}}
        approveAllPending={false}
        markAsPaid={vi.fn()}
        editingCell={null}
        setEditingCell={vi.fn()}
        setPayslipRow={vi.fn()}
        telegramDeliveryStatusByEmployee={{}}
        persistEmployeePaymentMethod={vi.fn()}
        employeeFieldSaving={null}
        openEmployeeDetail={vi.fn()}
        canApprove={false}
        canPay={false}
        isRTL={false}
      />
    );
    const { rerender } = render(table(visibleColumnIds));

    expect(screen.queryByRole('columnheader', { name: 'Bonus' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Uniform' })).not.toBeInTheDocument();
    expect(screen.getAllByText('1,150').length).toBeGreaterThan(0);
    expect(computeRow).toHaveBeenCalledTimes(1);

    rerender(table(new Set(columns.map((column) => column.id))));

    expect(screen.getByRole('columnheader', { name: 'Bonus' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Uniform' })).toBeInTheDocument();
    expect(screen.getAllByText('1,150').length).toBeGreaterThan(0);
    expect(computeRow).toHaveBeenCalledTimes(1);
  });
});
