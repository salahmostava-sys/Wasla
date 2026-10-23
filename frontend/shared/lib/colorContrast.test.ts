import { describe, expect, it } from 'vitest';

import { contrastRatio, getContrastTextColor, parseHexColor, readablePlatformText } from './colorContrast';

describe('colorContrast', () => {
  it('parses #rgb and #rrggbb, ignores alpha, rejects names', () => {
    expect(parseHexColor('#fff')).toEqual([255, 255, 255]);
    expect(parseHexColor('1f54ad')).toEqual([31, 84, 173]);
    expect(parseHexColor('#1f54adcc')).toEqual([31, 84, 173]);
    expect(parseHexColor('white')).toBeNull();
  });

  it('computes the WCAG ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#1f54ad', '#ffffff')).toBeCloseTo(7.17, 1);
  });

  it('picks the ink with the higher contrast, including mid-tones the old brightness rule got wrong', () => {
    expect(getContrastTextColor('#ffffff')).toBe('#000000');
    expect(getContrastTextColor('#1f54ad')).toBe('#ffffff');
    // Success green: white is 3.6:1, black is 5.8:1.
    expect(getContrastTextColor('#20975e')).toBe('#000000');
  });

  it('keeps a stored platform text colour that is readable', () => {
    expect(readablePlatformText('#1f54ad', '#ffffff')).toBe('#ffffff');
  });

  it('replaces stored pairs the browser review found unreadable', () => {
    // White on cyan (1.4:1) and green on yellow (2.9:1), both from apps rows.
    expect(readablePlatformText('#64eff2', '#ffffff')).toBe('#000000');
    expect(readablePlatformText('#fff700', '#008f37')).toBe('#000000');
  });

  it('falls back to computed ink when nothing usable is stored', () => {
    expect(readablePlatformText('#fff700', null)).toBe('#000000');
    expect(readablePlatformText('#1f54ad', 'white')).toBe('#ffffff');
  });
});
