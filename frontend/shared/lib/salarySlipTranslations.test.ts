import { describe, expect, it } from 'vitest';
import {
  getPaymentMethodLabel,
  getSlipTranslations,
  getStatusLabel,
  LANGUAGE_META,
} from './salarySlipTranslations';

describe('salarySlipTranslations utility', () => {
  it('provides language metadata for Arabic and English', () => {
    expect(LANGUAGE_META.ar.dir).toBe('rtl');
    expect(LANGUAGE_META.en.dir).toBe('ltr');
  });

  it('returns full translation dictionary for Arabic and English', () => {
    const ar = getSlipTranslations('ar');
    expect(ar.title).toBe('كشف راتب');
    expect(ar.currency).toBe('ر.س');

    const en = getSlipTranslations('en');
    expect(en.title).toBe('Salary Slip');
    expect(en.currency).toBe('SAR');
  });

  it('returns correct status labels for approved, paid, and pending', () => {
    expect(getStatusLabel('approved', 'ar')).toBe('معتمد');
    expect(getStatusLabel('paid', 'ar')).toBe('مصروف');
    expect(getStatusLabel('pending', 'ar')).toBe('معلّق');

    expect(getStatusLabel('approved', 'en')).toBe('Approved');
    expect(getStatusLabel('paid', 'en')).toBe('Paid');
    expect(getStatusLabel('pending', 'en')).toBe('Pending');
  });

  it('returns correct payment method labels', () => {
    expect(getPaymentMethodLabel('bank', 'ar')).toBe('تحويل بنكي');
    expect(getPaymentMethodLabel('cash', 'ar')).toBe('كاش');
    expect(getPaymentMethodLabel('bank', 'en')).toBe('Bank Transfer');
    expect(getPaymentMethodLabel('cash', 'en')).toBe('Cash');
  });
});
