import { describe, it, expect } from 'vitest';
import {
  hasAllQiwaComponents,
  missingQiwaComponentKeys,
  qiwaComponentsTotal,
  round2,
  validateQiwaContractConsistency,
  type QiwaComponents,
} from './qiwaContract';

const full: QiwaComponents = { basic: 2000, housing: 300, transport: 100, otherCash: 100 };

describe('qiwaContract', () => {
  it('round2 is decimal-safe', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(2500.005)).toBe(2500.01);
    expect(round2(NaN)).toBe(0);
  });

  it('detects complete vs incomplete components', () => {
    expect(hasAllQiwaComponents(full)).toBe(true);
    expect(hasAllQiwaComponents({ ...full, housing: null })).toBe(false);
    expect(missingQiwaComponentKeys({ ...full, housing: null, transport: null })).toEqual(['housing', 'transport']);
  });

  it('treats explicit zero as present (distinct from null)', () => {
    const withZeros: QiwaComponents = { basic: 2500, housing: 0, transport: 0, otherCash: 0 };
    expect(hasAllQiwaComponents(withZeros)).toBe(true);
    expect(missingQiwaComponentKeys(withZeros)).toEqual([]);
    expect(qiwaComponentsTotal(withZeros)).toBe(2500);
  });

  it('returns null total when any component missing', () => {
    expect(qiwaComponentsTotal({ ...full, otherCash: null })).toBeNull();
  });

  it('sums components decimal-safely', () => {
    expect(qiwaComponentsTotal(full)).toBe(2500);
    expect(qiwaComponentsTotal({ basic: 1000.1, housing: 0.1, transport: 0.1, otherCash: 0.1 })).toBe(1000.4);
  });

  describe('validateQiwaContractConsistency', () => {
    it('passes when total equals component sum', () => {
      expect(validateQiwaContractConsistency(full, 2500)).toEqual({ status: 'ok' });
    });

    it('flags mismatch (2500 components vs 3000 stored total)', () => {
      const r = validateQiwaContractConsistency(full, 3000);
      expect(r).toEqual({ status: 'mismatch', componentsTotal: 2500, storedTotal: 3000 });
    });

    it('is incomplete when a component is unknown', () => {
      expect(validateQiwaContractConsistency({ ...full, housing: null }, 2500)).toEqual({
        status: 'incomplete',
        missing: ['housing'],
      });
    });

    it('reports no-total when total is null but components complete', () => {
      expect(validateQiwaContractConsistency(full, null)).toEqual({ status: 'no-total' });
    });
  });
});
