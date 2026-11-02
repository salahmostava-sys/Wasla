import { describe, expect, it } from 'vitest';
import {
  deriveSaudiBankCode,
  isValidSaudiIban,
  normalizeIban,
  saudiBankName,
} from './saudiBank';

describe('saudiBank utility', () => {
  describe('normalizeIban', () => {
    it('handles null and undefined', () => {
      expect(normalizeIban(null)).toBe('');
      expect(normalizeIban(undefined)).toBe('');
    });

    it('strips spaces, dashes, and converts to uppercase', () => {
      expect(normalizeIban(' sa 80 8000-0000 1234 5678 9012 ')).toBe('SA8080000000123456789012');
    });
  });

  describe('isValidSaudiIban', () => {
    it('returns true for a valid 24-character Saudi IBAN', () => {
      expect(isValidSaudiIban('SA8080000000123456789012')).toBe(true);
      expect(isValidSaudiIban('sa 80 8000 0000 1234 5678 9012')).toBe(true);
    });

    it('returns false for invalid prefix or length', () => {
      expect(isValidSaudiIban('GB8080000000123456789012')).toBe(false);
      expect(isValidSaudiIban('SA80123')).toBe(false);
      expect(isValidSaudiIban(null)).toBe(false);
    });
  });

  describe('deriveSaudiBankCode', () => {
    it('derives the 2-digit bank code from a valid Saudi IBAN', () => {
      expect(deriveSaudiBankCode('SA8080000000123456789012')).toBe('80');
      expect(deriveSaudiBankCode('SA1010000000123456789012')).toBe('10');
    });

    it('returns null for an invalid IBAN', () => {
      expect(deriveSaudiBankCode('INVALID_IBAN')).toBeNull();
      expect(deriveSaudiBankCode(null)).toBeNull();
    });
  });

  describe('saudiBankName', () => {
    it('returns Arabic bank name by default', () => {
      expect(saudiBankName('80')).toBe('مصرف الراجحي');
      expect(saudiBankName('10')).toBe('البنك الأهلي السعودي');
    });

    it('returns English bank name when requested', () => {
      expect(saudiBankName('80', 'en')).toBe('Al Rajhi Bank');
      expect(saudiBankName('10', 'en')).toBe('Saudi National Bank');
    });

    it('names the digital banks', () => {
      expect(saudiBankName(deriveSaudiBankCode('SA4778000000001181159355'), 'en')).toBe('STC Bank');
    });

    it('returns null for unknown bank codes or null input', () => {
      expect(saudiBankName('999')).toBeNull();
      expect(saudiBankName(null)).toBeNull();
    });
  });
});
