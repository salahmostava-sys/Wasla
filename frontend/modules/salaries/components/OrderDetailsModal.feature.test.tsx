/**
 * FEATURE — "the base salary on the card matches the one in the table".
 *
 * Renders the real activity card and drives it the way a payroll clerk does:
 * click the activity button on the rider's row, read the salary on the card.
 *
 * The regression this guards: the table column and this card each derived the
 * base salary their own way, so one rider showed 1,095 in the column and
 * 1,128.00 on the card at the same time.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OrderDetailsModal } from './OrderDetailsModal';
import { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type {
  PlatformSalaryMetric,
  SalaryRow,
  SchemeData,
} from '@modules/salaries/types/salary.types';

const metric = (over: Partial<PlatformSalaryMetric> = {}): PlatformSalaryMetric => ({
  appName: 'Keeta',
  workType: 'orders',
  calculationMethod: 'tiered',
  ordersCount: 0,
  shiftDays: 0,
  salary: 0,
  ...over,
});

const buildRow = (over: Partial<SalaryRow> = {}): SalaryRow => ({
  id: 'row-1',
  dbId: null,
  dbVersion: null,
  employeeId: 'emp-1',
  employeeName: 'أحسن علي محمد أمير',
  jobTitle: 'مندوب توصيل',
  nationalId: '2599208333',
  city: 'مكة',
  cityKey: 'makkah',
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash',
  registeredApps: ['Keeta'],
  platformOrders: { Keeta: 376 },
  platformSalaries: { Keeta: 1128 },
  platformMetrics: { Keeta: metric({ ordersCount: 376, salary: 1128 }) },
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customDeductions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'pending',
  preferredLanguage: 'ar',
  phone: null,
  workDays: 12,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  // A previous engine run saved 1095 — the number that used to leak into the
  // table column while this card showed the scheme result.
  engineBaseSalary: 1095,
  ...over,
});

const scheme: SchemeData = {
  id: 'scheme-1',
  name: 'Keeta Scheme',
  name_en: null,
  status: 'active',
  scheme_type: 'order_based',
  target_orders: null,
  target_bonus: null,
  salary_scheme_tiers: [],
};

const openCard = async (row: SalaryRow) => {
  render(<OrderDetailsModal row={row} empPlatformScheme={{ 'emp-1': { Keeta: scheme } }} />);
  fireEvent.click(screen.getByRole('button', { name: /نشاط/ }));
  return within(await screen.findByRole('dialog'));
};

/** The headline card is the label plus the amount above it. */
const headlineText = (dialog: ReturnType<typeof within>) =>
  dialog.getByText('الراتب الأساسي').parentElement?.textContent ?? '';

describe('FEATURE: opening the activity card for a rider', () => {
  it('shows the same base salary the table column shows', async () => {
    const row = buildRow();
    const dialog = await openCard(row);

    // What the table column renders for this row.
    expect(computeSalaryRow(row).totalPlatformSalary).toBe(1128);

    // The card headline must be that same figure, formatted for display.
    expect(headlineText(dialog)).toContain('1,128.00');
    expect(headlineText(dialog)).not.toContain('1,095');
  });

  it('labels the headline as the base salary, not a net total', async () => {
    const dialog = await openCard(buildRow());

    expect(dialog.getByText('الراتب الأساسي')).toBeInTheDocument();
    expect(dialog.queryByText('إجمالي الراتب')).not.toBeInTheDocument();
  });

  it('breaks the salary down per platform under the headline', async () => {
    const dialog = await openCard(buildRow());

    expect(dialog.getByText('تفصيل النشاط حسب المنصة')).toBeInTheDocument();
    expect(dialog.getByText('Keeta')).toBeInTheDocument();
    expect(dialog.getByText(/متوسط: 3\.00 ر\.س \/ طلب/)).toBeInTheDocument();
  });

  it('identifies the rider so the number cannot be read against the wrong row', async () => {
    const dialog = await openCard(buildRow());

    expect(dialog.getByText('أحسن علي محمد أمير')).toBeInTheDocument();
    expect(dialog.getByText(/2599208333/)).toBeInTheDocument();
  });
});

describe('FEATURE: the card reflects what the schemes actually produced', () => {
  it('shows zero when the platform has orders but no scheme output', async () => {
    // An unconfigured scheme must read as 0.00 rather than borrowing the old
    // saved figure — approval is blocked in this state anyway.
    const row = buildRow({
      platformSalaries: { Keeta: 0 },
      platformMetrics: { Keeta: metric({ ordersCount: 376, calculationMethod: null }) },
    });

    const dialog = await openCard(row);

    expect(computeSalaryRow(row).totalPlatformSalary).toBe(0);
    expect(headlineText(dialog)).toContain('0.00');
    expect(headlineText(dialog)).not.toContain('1,095');
  });

  it('adds every platform up on the headline', async () => {
    const row = buildRow({
      platformOrders: { Keeta: 376, Talabat: 200 },
      platformSalaries: { Keeta: 1128, Talabat: 872 },
      platformMetrics: {
        Keeta: metric({ ordersCount: 376, salary: 1128 }),
        Talabat: metric({ appName: 'Talabat', ordersCount: 200, salary: 872 }),
      },
      registeredApps: ['Keeta', 'Talabat'],
    });

    const dialog = await openCard(row);

    expect(headlineText(dialog)).toContain('2,000.00');
  });

  it('does not claim an extra target bonus for a target_salary scheme without target_bonus', async () => {
    const targetSalaryScheme: SchemeData = {
      ...scheme,
      scheme_type: 'target_salary',
      target_orders: 350,
      target_bonus: null,
    };
    render(<OrderDetailsModal row={buildRow()} empPlatformScheme={{ 'emp-1': { Keeta: targetSalaryScheme } }} />);
    fireEvent.click(screen.getByRole('button', { name: /نشاط/ }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByText(/مكافأة إضافية مضافة/)).not.toBeInTheDocument();
  });
});
