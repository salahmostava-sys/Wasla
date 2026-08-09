import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SalaryTableFooter } from './SalaryTableFooter';
import type { SalaryTableTotals } from './salaryTableLayout';

const totals: SalaryTableTotals = {
  platformOrders: { HungerStation: 120 },
  platformShiftDays: { HungerStation: 18 },
  platformSalariesTotals: { HungerStation: 4250 },
  customColTotals: { 'custom:uniform': 125 },
  totalOrders: 120,
  totalShiftDays: 18,
  platformSalaries: 4250,
  platformIncome: 6000,
  workDaysSum: 42,
  fuelCost: 900,
  kilometers: 3200,
  incentives: 300,
  sickAllowance: 0,
  totalAdditions: 300,
  totalWithSalary: 4550,
  advance: 500,
  externalDed: 0,
  violations: 75,
  totalDed: 700,
  net: -350,
  transfer: 0,
  remaining: -350,
};

describe('SalaryTableFooter', () => {
  it('renders row averages and dynamic platform and deduction totals', () => {
    render(
      <table>
        <SalaryTableFooter
          totals={totals}
          rowCount={2}
          platforms={['HungerStation']}
          customColumns={[{ fullKey: 'custom:uniform' }]}
        />
      </table>,
    );

    expect(screen.getByText('21')).toBeInTheDocument();
    expect(screen.getAllByText('120 طلب')).toHaveLength(2);
    expect(screen.getAllByText('18 دوام')).toHaveLength(2);
    expect(screen.getByText('125')).toBeInTheDocument();
    expect(screen.getAllByText('-350')[0]).toHaveClass('text-destructive');
  });
});
