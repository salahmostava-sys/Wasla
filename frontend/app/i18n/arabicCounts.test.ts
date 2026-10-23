import { describe, expect, it } from 'vitest';
import { fixArabicCounts } from './arabicCounts';

describe('fixArabicCounts', () => {
  it.each([
    ['عمل أقل من 3 أيام: 1 مندوب', 'عمل أقل من 3 أيام: مندوب واحد'],
    ['ممتاز: 10 مندوب • ضعيف: 9 مندوب', 'ممتاز: 10 مناديب • ضعيف: 9 مناديب'],
    ['2 أيام — 14 طلب', 'يومين — 14 طلب'],
    ['37 مندوب', '37 مندوباً'],
    ['من أصل 100 مندوب', 'من أصل 100 مندوب'],
    ['أيام النشاط: 7 أيام', 'أيام النشاط: 7 أيام'],
    ['(20 يوم)', '(20 يوماً)'],
    ['2 يوم 3 ساعة', 'يومين 3 ساعات'],
    ['1 ساعة', 'ساعة واحدة'],
  ])('%s → %s', (input, expected) => {
    expect(fixArabicCounts(input)).toBe(expected);
  });

  it('leaves a phrase alone when another word depends on the noun', () => {
    expect(fixArabicCounts('12 يوم عمل')).toBe('12 يوم عمل');
    expect(fixArabicCounts('2 مندوب نشط')).toBe('2 مندوب نشط');
  });

  it('leaves units and decimals alone', () => {
    expect(fixArabicCounts('504.6 طلب/يوم')).toBe('504.6 طلب/يوم');
    expect(fixArabicCounts('12.5 يوم')).toBe('12.5 يوم');
    expect(fixArabicCounts('300 طلب/مندوب')).toBe('300 طلب/مندوب');
    expect(fixArabicCounts('بدون أرقام')).toBe('بدون أرقام');
  });
});
