import { describe, expect, it } from 'vitest';
import { parseTargetInput } from './targetInput';

describe('parseTargetInput', () => {
  it('reads Arabic digits and thousands separators', () => {
    expect(parseTargetInput('١٢٠٠', 0)).toEqual({ ok: true, value: 1200 });
    expect(parseTargetInput('1,200', 0)).toEqual({ ok: true, value: 1200 });
    expect(parseTargetInput(' 900 ', null)).toEqual({ ok: true, value: 900 });
  });

  it('treats an empty field as the given empty value', () => {
    expect(parseTargetInput('', 0)).toEqual({ ok: true, value: 0 });
    expect(parseTargetInput('  ', null)).toEqual({ ok: true, value: null });
  });

  it('rejects input that is not a whole number instead of turning it into 0', () => {
    expect(parseTargetInput('-', 0)).toEqual({ ok: false });
    expect(parseTargetInput('12abc', null)).toEqual({ ok: false });
    expect(parseTargetInput('-5', 0)).toEqual({ ok: false });
    expect(parseTargetInput('1.5', 0)).toEqual({ ok: false });
  });
});
