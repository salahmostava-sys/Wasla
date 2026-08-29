import { describe, expect, it } from 'vitest';
import { buildWpsExport, canExportWps, type WpsEmployeeInput } from './wpsExport';
import type { QiwaComponents } from './qiwaContract';

const VALID_IBAN = 'SA0380000000608010167519';

const emp = (qiwa: QiwaComponents, over: Partial<WpsEmployeeInput> = {}): WpsEmployeeInput => ({
  employeeId: 'e1',
  name: 'موظف قوى',
  nationalId: '1234567890',
  iban: VALID_IBAN,
  paymentMethod: 'bank',
  basicSalary: 3000, // internal Wasla base salary (payroll) — must NOT drive WPS
  otherAllowances: 0, // no current-period extra entitlements in the base fixture
  deductions: 0,
  netSalary: 2275, // actual amount paid/transferred
  qiwa,
  ...over,
});

describe('official Qiwa → WPS mapping', () => {
  // Critical P0 regression fixture.
  const critical: QiwaComponents = { basic: 2000, housing: 300, transport: 100, otherCash: 100 };

  it('maps BAS-MOL / HALI-MOL / OEA-MOL from Qiwa contractual components', () => {
    const row = buildWpsExport([emp(critical)]).rows[0];
    expect(row.basMol).toBe(2000); // BAS-MOL ← qiwa_basic_salary
    expect(row.haliMol).toBe(300); // HALI-MOL ← qiwa_housing_allowance
    expect(row.oeaMol).toBe(200); // OEA-MOL contractual portion = transport + other
  });

  it('AMT-B32 is the actual amount paid, never a Qiwa value', () => {
    const row = buildWpsExport([emp(critical)]).rows[0];
    expect(row.amtB32).toBe(2275);
  });

  it('ALL-MOL equals BAS-MOL + HALI-MOL + OEA-MOL', () => {
    const row = buildWpsExport([emp(critical)]).rows[0];
    expect(row.allMol).toBe(row.basMol + row.haliMol + row.oeaMol);
    expect(row.allMol).toBe(2500);
  });

  it('adds legitimate current-period entitlements into OEA-MOL (incentives/bonuses)', () => {
    // 200 contractual + 150 current-period additions.
    const row = buildWpsExport([emp(critical, { otherAllowances: 150 })]).rows[0];
    expect(row.oeaMol).toBe(350);
    expect(row.allMol).toBe(2650);
  });

  it('does not let Qiwa values replace the actual payment (internal base differs)', () => {
    const row = buildWpsExport([emp(critical)]).rows[0];
    // Internal base salary (3000) is unrelated to any official field here.
    expect(row.basMol).not.toBe(3000);
    expect(row.amtB32).toBe(2275);
  });

  it('uses ALL-MOL, including housing, for the net-to-gross compliance warning', () => {
    // 1200 is above half of the obsolete 2200 calculation, but below half of
    // ALL-MOL (2500). Housing must be part of the compliance denominator.
    const result = buildWpsExport([emp(critical, { netSalary: 1200 })]);
    expect(result.warnings).toEqual([{ name: 'موظف قوى', reason: 'net_below_half_gross' }]);
  });

  it('is decimal-safe for OEA/ALL sums', () => {
    const row = buildWpsExport([emp({ basic: 1000.1, housing: 0.1, transport: 0.1, otherCash: 0.1 })]).rows[0];
    expect(row.oeaMol).toBe(0.2);
    expect(row.allMol).toBe(1000.4);
  });
});

describe('fail-closed on missing Qiwa contractual data', () => {
  it('blocks an employee when any component is NULL and keeps them out of all files', () => {
    const result = buildWpsExport([emp({ basic: 2000, housing: null, transport: 100, otherCash: 100 })]);
    expect(result.rows).toHaveLength(0);
    expect(result.blocked).toHaveLength(1);
    expect(result.blocked[0].missing).toEqual(['housing']);
    expect(canExportWps(result)).toBe(false);
  });

  it('does not substitute base salary / internal allowances / zero for missing data', () => {
    const result = buildWpsExport([emp({ basic: null, housing: null, transport: null, otherCash: null })]);
    expect(result.rows).toHaveLength(0);
    expect(result.blocked[0].missing).toEqual(['basic', 'housing', 'transport', 'otherCash']);
  });

  it('treats explicit zero as a valid value (not missing)', () => {
    const result = buildWpsExport([emp({ basic: 2500, housing: 0, transport: 0, otherCash: 0 })]);
    expect(result.blocked).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].basMol).toBe(2500);
    expect(result.rows[0].haliMol).toBe(0);
    expect(result.rows[0].oeaMol).toBe(0);
    expect(canExportWps(result)).toBe(true);
  });

  it('allows a fully-populated set to export while a sibling is blocked', () => {
    const result = buildWpsExport([
      emp({ basic: 2000, housing: 300, transport: 100, otherCash: 100 }, { employeeId: 'ok', nationalId: '1000000001' }),
      emp({ basic: 2000, housing: null, transport: 100, otherCash: 100 }, { employeeId: 'bad', name: 'ناقص', nationalId: '1000000002' }),
    ]);
    expect(result.rows).toHaveLength(1);
    expect(result.blocked).toHaveLength(1);
    // Whole export must fail closed while any employee is blocked.
    expect(canExportWps(result)).toBe(false);
  });
});
