/**
 * INTEGRATION — the whole base-salary pipeline, end to end, no UI.
 *
 * Wires the real modules together in the order the salaries page uses them:
 *
 *   buildSalaryRows        raw employees + saved records + engine preview → rows
 *        ↓
 *   computeSalaryRow       what the table column and totals footer render
 *        ↓
 *   buildSalaryRowSnapshot what approval writes to sheet_snapshot
 *        ↓
 *   netSalaryFromSnapshot  what that approved snapshot is later worth
 *
 * Nothing is mocked — these are pure functions over plain data — so a break
 * anywhere along the chain surfaces here rather than in the browser.
 */
import { describe, expect, it } from 'vitest';
import { buildSalaryRows, buildSalaryRowSnapshot, netSalaryFromSnapshot } from './salaryDomain';
import { getDisplayedBaseSalary } from './salaryUtils';
import { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';

const employee = {
  id: 'emp-1',
  name: 'أحسن علي محمد أمير',
  job_title: 'مندوب توصيل',
  national_id: '2599208333',
  city: 'makkah',
  iban: null,
  preferred_language: 'ar',
  phone: '0550000000',
};

const keetaScheme = {
  id: 'scheme-1',
  name: 'Keeta Scheme',
  name_en: null,
  status: 'active',
  scheme_type: 'order_based' as const,
  target_orders: null,
  target_bonus: null,
  salary_scheme_tiers: [],
};

/**
 * The engine preview for the month: 376 orders on Keeta worth 1128.00.
 * This is the scheme output — the one number the page is allowed to believe.
 */
const previewWith1128 = {
  'emp-1': {
    base_salary: 1128,
    advance_deduction: 0,
    external_deduction: 0,
    total_shift_days: 0,
    platform_breakdown: {
      Keeta: {
        appName: 'Keeta',
        workType: 'orders' as const,
        calculationMethod: 'tiered',
        ordersCount: 376,
        shiftDays: 0,
        salary: 1128,
      },
    },
  },
};

/** A snapshot frozen at approval time: 300 orders worth 900. */
const approvedSnapshotOf900 = {
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash' as const,
  platformOrders: { Keeta: 300 },
  platformSalaries: { Keeta: 900 },
  platformMetrics: {
    Keeta: {
      appName: 'Keeta',
      workType: 'orders' as const,
      calculationMethod: 'tiered',
      ordersCount: 300,
      shiftDays: 0,
      salary: 900,
    },
  },
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customDeductions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  externalDeduction: 0,
  platformIncome: 0,
  engineBaseSalary: 900,
};

type BuildArgs = Parameters<typeof buildSalaryRows>[0];

const buildRowsWith = (
  savedMap: BuildArgs['savedMap'],
  extra: Partial<Pick<BuildArgs, 'advInstIds' | 'deductedInstIds'>> = {},
) =>
  buildSalaryRows({
    employees: [employee],
    selectedMonth: '2026-05',
    platformNames: ['Keeta'],
    appNameToId: { Keeta: 'keeta-id' },
    appWorkTypeMap: { Keeta: 'orders' },
    rulesMap: { 'keeta-id': [] },
    appSchemeMap: { Keeta: keetaScheme },
    ordMap: { 'emp-1': { Keeta: 376 } },
    attendanceDaysMap: {},
    savedMap,
    previewMap: previewWith1128,
    advInstIds: {},
    deductedInstIds: {},
    advRemainingMap: {},
    fuelCostMap: {},
    ...extra,
  });

describe('INTEGRATION: a stale saved record never overrides the schemes', () => {
  /**
   * The exact reported case. salary_records holds base_salary = 1095 from an
   * earlier engine run, with no sheet_snapshot. The schemes now produce 1128
   * for the same 376 orders.
   */
  const rows = buildRowsWith({
    'emp-1': {
      is_approved: false,
      net_salary: 1095,
      base_salary: 1095,
      allowances: 0,
      attendance_deduction: 0,
      advance_deduction: 0,
      external_deduction: 0,
      manual_deduction: 0,
      payment_method: 'cash',
      sheet_snapshot: null,
    },
  });

  it('carries the scheme result into the row, not the saved figure', () => {
    expect(rows).toHaveLength(1);
    expect(rows[0].platformSalaries.Keeta).toBe(1128);
    expect(rows[0].platformOrders.Keeta).toBe(376);
  });

  it('still keeps the saved figure available without ever preferring it', () => {
    // engineBaseSalary remains on the row — it is the manual base salary for
    // administrative staff — but it must lose to any scheme output.
    expect(rows[0].engineBaseSalary).toBe(1095);
    expect(getDisplayedBaseSalary(rows[0])).toBe(1128);
  });

  it('shows one number in the table column and the activity card alike', () => {
    const computed = computeSalaryRow(rows[0]);
    const cardTotal = getDisplayedBaseSalary(rows[0]);

    expect(computed.totalPlatformSalary).toBe(1128);
    expect(cardTotal).toBe(computed.totalPlatformSalary);
  });

  it('carries that same number through approval into the snapshot', () => {
    const snapshot = buildSalaryRowSnapshot(rows[0]);

    expect(snapshot.platformSalaries.Keeta).toBe(1128);
    expect(snapshot.advanceInstallmentIds).toEqual(rows[0].advanceInstallmentIds);
    expect(netSalaryFromSnapshot(snapshot)).toBe(1128);
  });
});

describe('INTEGRATION: an approved snapshot stays the historical record', () => {
  /**
   * Approved and paid rows keep the snapshot taken at approval time — the
   * deliberate boundary. Recomputing them from today's schemes would rewrite
   * money that has already been signed off.
   *
   * Payment state comes from the durable salary record, not live installment
   * counts; a pending advance installment does not make an approved row paid.
   */
  const rows = buildRowsWith(
    {
      'emp-1': {
        is_approved: true,
        net_salary: 900,
        base_salary: 900,
        allowances: 0,
        attendance_deduction: 0,
        advance_deduction: 0,
        external_deduction: 0,
        manual_deduction: 0,
        payment_method: 'cash',
        sheet_snapshot: approvedSnapshotOf900,
      },
    },
    { advInstIds: { 'emp-1': ['inst-1'] } },
  );

  it('resolves to an approved, not yet closed, row', () => {
    expect(rows[0].status).toBe('approved');
  });

  it('renders the approved amount, not this month s recomputation', () => {
    expect(rows[0].platformSalaries.Keeta).toBe(900);
    expect(computeSalaryRow(rows[0]).totalPlatformSalary).toBe(900);
  });

  it('flags the divergence instead of silently overwriting it', () => {
    // The snapshot says 300 orders; the engine now says 376. That mismatch is
    // exactly what snapshotStale exists to surface to the approver.
    expect(rows[0].snapshotStale).toBe(true);
  });
});

describe('INTEGRATION: a paid row is closed and never flagged', () => {
  const rows = buildRowsWith({
    'emp-1': {
      is_approved: true,
      net_salary: 900,
      base_salary: 900,
      allowances: 0,
      attendance_deduction: 0,
      advance_deduction: 0,
      external_deduction: 0,
      paid_at: '2026-05-31T12:00:00.000Z',
      paid_by: 'user-1',
      manual_deduction: 0,
      payment_method: 'cash',
      sheet_snapshot: approvedSnapshotOf900,
    },
  });

  it('keeps the paid amount and raises no staleness warning', () => {
    expect(rows[0].status).toBe('paid');
    expect(computeSalaryRow(rows[0]).totalPlatformSalary).toBe(900);
    expect(rows[0].snapshotStale).toBe(false);
  });
});

describe('INTEGRATION: installment lifecycle never implies salary payment', () => {
  const rows = buildRowsWith({
    'emp-1': {
      is_approved: true,
      net_salary: 900,
      base_salary: 900,
      allowances: 0,
      attendance_deduction: 0,
      advance_deduction: 0,
      external_deduction: 0,
      manual_deduction: 0,
      payment_method: 'cash',
      sheet_snapshot: approvedSnapshotOf900,
    },
  }, {
    advInstIds: {},
    deductedInstIds: { 'emp-1': ['completed-advance-installment'] },
  });

  it('keeps a no-advance approved salary approved', () => {
    expect(rows[0].status).toBe('approved');
  });

  it('keeps a salary unpaid even when an advance installment is already deducted', () => {
    expect(rows[0].status).not.toBe('paid');
  });
});

describe('INTEGRATION: administrative staff with no platform activity', () => {
  const rows = buildSalaryRows({
    employees: [{ ...employee, id: 'emp-2', job_title: 'محاسب' }],
    selectedMonth: '2026-05',
    platformNames: ['Keeta'],
    appNameToId: { Keeta: 'keeta-id' },
    appWorkTypeMap: { Keeta: 'orders' },
    rulesMap: { 'keeta-id': [] },
    appSchemeMap: { Keeta: keetaScheme },
    ordMap: {},
    attendanceDaysMap: {},
    savedMap: {},
    previewMap: {
      'emp-2': {
        base_salary: 4500,
        advance_deduction: 0,
        external_deduction: 0,
        total_shift_days: 0,
        platform_breakdown: {},
      },
    },
    advInstIds: {},
    deductedInstIds: {},
    advRemainingMap: {},
    fuelCostMap: {},
  });

  it('falls back to the manual base salary when no scheme applies', () => {
    expect(rows).toHaveLength(1);
    expect(getDisplayedBaseSalary(rows[0])).toBe(4500);
    expect(computeSalaryRow(rows[0]).totalPlatformSalary).toBe(4500);
  });
});
