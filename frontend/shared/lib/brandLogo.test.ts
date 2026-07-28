import { describe, expect, it } from 'vitest';
import { brandLogoSrc } from './brandLogo';

describe('brandLogo utility', () => {
  it('returns undefined for empty, null, or whitespace logo urls', () => {
    expect(brandLogoSrc(null)).toBeUndefined();
    expect(brandLogoSrc(undefined)).toBeUndefined();
    expect(brandLogoSrc('')).toBeUndefined();
    expect(brandLogoSrc('   ')).toBeUndefined();
  });

  it('returns trimmed logo url for valid inputs', () => {
    expect(brandLogoSrc(' https://example.com/logo.png ')).toBe(
      'https://example.com/logo.png'
    );
    expect(brandLogoSrc('https://example.com/logo.png', '2026-01-01')).toBe(
      'https://example.com/logo.png'
    );
  });
});
