import { describe, expect, it } from 'vitest';
import { formatCurrency } from '@shared/lib/formatters';
import type { Advance, Employee, SalaryRecord } from '@modules/employees/components/profile/employeeProfile.types';
import { buildAccountStatementHtml, type AccountStatementLabels } from './accountStatement';
import { advanceRemaining } from './advanceRemaining';

const labels: AccountStatementLabels = {
  title: 'Account statement',
  salaries: 'Salaries',
  advances: 'Advances',
  month: 'Month',
  net: 'Net',
  amount: 'Amount',
  remaining: 'Remaining',
  date: 'Date',
  empty: 'No records',
};

const employee = { id: 'e1', name: 'Salah', phone: '0597194940' } as unknown as Employee;

const salary = (month: string, net: number) => ({ id: month, month_year: month, net_salary: net }) as unknown as SalaryRecord;

const advance = {
  id: 'a1', amount: 3000, monthly_amount: 750, disbursement_date: '2026-01-10', first_deduction_month: '2026-02', status: 'active',
  advance_installments: [
    { id: 'i1', month_year: '2026-02', amount: 750, status: 'deducted' },
    { id: 'i2', month_year: '2026-03', amount: 750, status: 'pending' },
  ],
} as Advance;

describe('advanceRemaining', () => {
  it('subtracts only deducted installments', () => {
    expect(advanceRemaining(advance)).toBe(2250);
  });

  it('never goes below zero', () => {
    expect(advanceRemaining({ ...advance, amount: 500 })).toBe(0);
  });
});

describe('buildAccountStatementHtml', () => {
  it('lists one row per salary month with its formatted net', () => {
    const html = buildAccountStatementHtml({ employee, salaries: [salary('2026-11', 3400), salary('2026-10', 3100)], advances: [], labels, dir: 'rtl' });
    expect(html).toContain('2026-11');
    expect(html).toContain(formatCurrency(3400));
    expect(html).toContain(formatCurrency(3100));
  });

  it('shows each advance with its remaining balance', () => {
    const html = buildAccountStatementHtml({ employee, salaries: [], advances: [advance], labels, dir: 'rtl' });
    expect(html).toContain(formatCurrency(3000));
    expect(html).toContain(formatCurrency(2250));
  });

  it('prints an explicit empty line when there is nothing to list', () => {
    const html = buildAccountStatementHtml({ employee, salaries: [], advances: [], labels, dir: 'rtl' });
    expect(html.match(/No records/g)).toHaveLength(2);
    expect(html).not.toContain('<td>2026');
  });

  it('escapes the employee name', () => {
    const html = buildAccountStatementHtml({ employee: { ...employee, name: 'A <b>&' }, salaries: [], advances: [], labels, dir: 'ltr' });
    expect(html).toContain('A &lt;b&gt;&amp;');
    expect(html).not.toContain('<b>&');
  });

  it('sets the reading direction', () => {
    expect(buildAccountStatementHtml({ employee, salaries: [], advances: [], labels, dir: 'ltr' })).toContain('dir="ltr"');
  });
});
