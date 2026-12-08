import { describe, expect, it } from 'vitest';
import { toTelUrl, toWhatsAppUrl } from './phoneLinks';

describe('toWhatsAppUrl', () => {
  it.each([
    ['0597194940', 'https://wa.me/966597194940'],
    ['597194940', 'https://wa.me/966597194940'],
    ['+966 59 719 4940', 'https://wa.me/966597194940'],
    ['00966597194940', 'https://wa.me/966597194940'],
    ['+20 100 123 4567', 'https://wa.me/201001234567'],
  ])('turns %s into %s', (phone, url) => {
    expect(toWhatsAppUrl(phone)).toBe(url);
  });

  it.each(['', null, undefined, 'abc', '123'])('returns null for %s', (phone) => {
    expect(toWhatsAppUrl(phone)).toBeNull();
  });
});

describe('toTelUrl', () => {
  it('dials the digits as written', () => {
    expect(toTelUrl('059 719 4940')).toBe('tel:0597194940');
    expect(toTelUrl('+966 59 719 4940')).toBe('tel:+966597194940');
  });

  it.each(['', null, undefined, '12'])('returns null for %s', (phone) => {
    expect(toTelUrl(phone)).toBeNull();
  });
});
