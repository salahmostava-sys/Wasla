import { describe, expect, it } from 'vitest';
import {
  formatIBAN,
  getSaudiBankColor,
  getSaudiBankName,
  isValidIBAN,
  SAUDI_BANKS,
} from './banks';

describe('banks utility', () => {
  describe('getSaudiBankName', () => {
    it('returns null for empty or non-Saudi IBANs', () => {
      expect(getSaudiBankName(null)).toBeNull();
      expect(getSaudiBankName('')).toBeNull();
      expect(getSaudiBankName('GB8080000000123456789012')).toBeNull();
      expect(getSaudiBankName('SA80')).toBeNull();
    });

    it('returns bank name for valid Saudi IBAN', () => {
      // SA + 80 (check digits) + 80 (Al Rajhi code)
      expect(getSaudiBankName('SA8080000000123456789012')).toBe('مصرف الراجحي');
      // SA + 00 (check digits) + 10 (SNB code)
      expect(getSaudiBankName('sa 00 1000 0000 1234 5678 9012')).toBe('البنك الأهلي السعودي');
    });

    it('names the banks whose codes an older table had swapped', () => {
      expect(getSaudiBankName('SA0505000068201234567000')).toBe('مصرف الإنماء');
      expect(getSaudiBankName('SA1515000000123456789012')).toBe('بنك البلاد');
      expect(getSaudiBankName('SA5555000000123456789012')).toBe('البنك السعودي الفرنسي');
      expect(getSaudiBankName('SA6060000000123456789012')).toBe('بنك الجزيرة');
    });

    it('reads an IBAN typed without its SA prefix', () => {
      expect(getSaudiBankName('0380000000608010167519')).toBe('مصرف الراجحي');
    });

    it('returns null for unknown bank code', () => {
      // SA + 00 (check digits) + 77 (unknown code)
      expect(getSaudiBankName('SA0077000000123456789012')).toBeNull();
    });
  });

  describe('getSaudiBankColor', () => {
    it('returns default color for null or invalid IBAN', () => {
      expect(getSaudiBankColor(null)).toBe('text-muted-foreground');
      expect(getSaudiBankColor('INVALID')).toBe('text-muted-foreground');
    });

    it('returns specific bank color class for known bank', () => {
      // SA + 00 + 80 (Al Rajhi)
      expect(getSaudiBankColor('SA0080000000123456789012')).toBe('text-blue-800');
      // SA + 00 + 10 (SNB)
      expect(getSaudiBankColor('SA0010000000123456789012')).toBe('text-emerald-600');
    });
  });

  describe('isValidIBAN', () => {
    it('returns false for empty or non-string input', () => {
      expect(isValidIBAN(null)).toBe(false);
      expect(isValidIBAN('')).toBe(false);
    });

    it('returns false if IBAN length for SA is not 24', () => {
      expect(isValidIBAN('SA80123')).toBe(false);
    });

    it('validates a valid Saudi IBAN using MOD-97 algorithm', () => {
      // Valid Saudi IBAN MOD-97 check
      // Note: SA + 2 check digits + 20 alphanumeric
      // E.g., SA0380000000608010167519 is a valid IBAN structure
      expect(isValidIBAN('SA0380000000608010167519')).toBe(true);
    });

    it('returns false for invalid check digits', () => {
      expect(isValidIBAN('SA9980000000608010167519')).toBe(false);
    });
  });

  describe('formatIBAN', () => {
    it('returns empty string for null input', () => {
      expect(formatIBAN(null)).toBe('');
    });

    it('formats IBAN into 4-character blocks', () => {
      expect(formatIBAN('SA8080000000123456789012')).toBe('SA80 8000 0000 1234 5678 9012');
    });
  });

  describe('SAUDI_BANKS catalog', () => {
    it('contains major Saudi banks', () => {
      expect(SAUDI_BANKS['80']).toBeDefined();
      expect(SAUDI_BANKS['10']).toBeDefined();
      expect(SAUDI_BANKS['60']).toBeDefined();
    });
  });
});
