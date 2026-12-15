import { describe, expect, it } from 'vitest';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { buildSalaryTablePrintHtml, type PrintTableParams } from './salaryPrintTemplate';

const UNREGISTERED_CELL = '<td style="text-align:center;color:#ccc">—</td>';

const row = {
  employeeName: 'أحمد',
  registeredApps: ['Talabat'],
  platformOrders: { Talabat: 12 },
  status: 'approved',
  paymentMethod: 'cash',
  hasIban: false,
  transfer: 0,
} as unknown as SalaryRow;

const computeRow = (() => ({
  totalPlatformSalary: 1000,
  totalAdditions: 0,
  totalDeductions: 0,
  netSalary: 1000,
})) as unknown as PrintTableParams['computeRow'];

const build = (platforms: string[]) =>
  buildSalaryTablePrintHtml({
    rows: [row],
    platforms,
    platformColors: {},
    monthLabel: '2026-03',
    projectName: 'Wasla',
    computeRow,
  });

describe('buildSalaryTablePrintHtml platform columns', () => {
  it('prints the order count for a platform the rider is registered on', () => {
    const html = build(['Talabat']);
    expect(html).toContain('<td style="text-align:center">12</td>');
    expect(html).not.toContain(UNREGISTERED_CELL);
  });

  it('prints a dash cell for a platform the rider is not registered on', () => {
    const html = build(['Talabat', 'Jahez']);
    expect(html.split(UNREGISTERED_CELL)).toHaveLength(2);
  });
});
