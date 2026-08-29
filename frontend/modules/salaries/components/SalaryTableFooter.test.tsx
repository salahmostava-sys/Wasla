import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SalaryTableFooter } from './SalaryTableFooter';
import { SalaryTableHeader } from './SalaryTableHeader';
import type { SalaryTableTotals } from './salaryTableLayout';
import {
  buildSalaryTableColumns,
  customSalaryColumnId,
  platformSalaryColumnId,
  SALARY_COLUMN_IDS,
} from '../lib/salaryTableColumns';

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
          customColumns={[
            { fullKey: 'custom:bonus', columnType: 'bonus' },
            { fullKey: 'custom:uniform', columnType: 'deduction' },
          ]}
        />
      </table>,
    );

    expect(screen.getByText('21')).toBeInTheDocument();
    expect(screen.getAllByText('120 طلب')).toHaveLength(2);
    expect(screen.getAllByText('18 دوام')).toHaveLength(2);
    expect(screen.getByText('125')).toBeInTheDocument();
    expect(screen.getAllByText('-350')[0]).toHaveClass('text-destructive');
  });

  it('uses the same semantic tone in totals for additions and deductions', () => {
    render(
      <table>
        <SalaryTableFooter
          totals={{
            ...totals,
            customColTotals: { 'custom:bonus': 200, 'custom:uniform': 125 },
          }}
          rowCount={2}
          platforms={[]}
          customColumns={[
            { fullKey: 'custom:bonus', columnType: 'bonus' },
            { fullKey: 'custom:uniform', columnType: 'deduction' },
          ]}
        />
      </table>,
    );

    expect(screen.getByText('200').closest('td')).toHaveClass('!bg-success/[0.10]');
    expect(screen.getByText('125').closest('td')).toHaveClass('!bg-destructive/[0.10]');
  });

  it('keeps the footer aligned with every leaf header column', () => {
    const { container } = render(
      <table>
        <SalaryTableHeader
          platforms={['HungerStation']}
          platformColors={{ HungerStation: { header: '#fff', headerText: '#111' } }}
          customColumns={[
            { fullKey: 'custom:bonus', columnType: 'bonus', label: 'مكافأة' },
            { fullKey: 'custom:uniform', columnType: 'deduction', label: 'الزي' },
          ]}
          additionColumnCount={4}
          deductionColumnCount={4}
          sortField={null}
          sortDir={null}
          onSort={() => undefined}
        />
        <SalaryTableFooter
          totals={totals}
          rowCount={2}
          platforms={['HungerStation']}
          customColumns={[
            { fullKey: 'custom:bonus', columnType: 'bonus' },
            { fullKey: 'custom:uniform', columnType: 'deduction' },
          ]}
        />
      </table>,
    );

    expect(container.querySelectorAll('thead tr:last-child th')).toHaveLength(
      container.querySelectorAll('tfoot td').length,
    );
  });

  it('hides the same dynamic columns from the header and footer while totals remain unchanged', () => {
    const columns = buildSalaryTableColumns(['HungerStation'], {
      HungerStation: [
        { key: 'bonus', label: 'مكافأة', column_type: 'bonus' },
        { key: 'uniform', label: 'الزي', column_type: 'deduction' },
      ],
    });
    const visibleColumnIds = new Set(columns.map((column) => column.id));
    visibleColumnIds.delete(platformSalaryColumnId('HungerStation'));
    visibleColumnIds.delete(customSalaryColumnId('HungerStation___bonus'));
    visibleColumnIds.delete(SALARY_COLUMN_IDS.advanceDeduction);

    const { container } = render(
      <table>
        <SalaryTableHeader
          platforms={['HungerStation']}
          platformColors={{ HungerStation: { header: '#fff', headerText: '#111' } }}
          customColumns={[
            { fullKey: 'HungerStation___bonus', label: 'مكافأة', columnType: 'bonus' },
            { fullKey: 'HungerStation___uniform', label: 'الزي', columnType: 'deduction' },
          ]}
          visibleColumnIds={visibleColumnIds}
          sortField={null}
          sortDir={null}
          onSort={() => undefined}
        />
        <SalaryTableFooter
          totals={totals}
          rowCount={2}
          platforms={['HungerStation']}
          customColumns={[
            { fullKey: 'HungerStation___bonus', columnType: 'bonus' },
            { fullKey: 'HungerStation___uniform', columnType: 'deduction' },
          ]}
          visibleColumnIds={visibleColumnIds}
        />
      </table>,
    );

    expect(screen.queryByText('HungerStation')).not.toBeInTheDocument();
    expect(screen.queryByText('مكافأة')).not.toBeInTheDocument();
    expect(screen.queryByText('سلف')).not.toBeInTheDocument();
    expect(screen.getByText('الزي')).toBeInTheDocument();
    expect(container.querySelectorAll('thead tr:last-child th')).toHaveLength(
      container.querySelectorAll('tfoot td').length,
    );
    expect(screen.getByText('4,550')).toBeInTheDocument();
    expect(screen.getByText('700')).toBeInTheDocument();
  });
});
