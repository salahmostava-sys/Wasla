import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARABIC_LOCALE, uiLocale } from './formatters';
import { generateMonths } from '@modules/salaries/lib/salaryMonths';

/**
 * In browsers 'ar-SA' (and 'ar-SA-u-nu-latn') defaults to the Hijri Umm al-Qura
 * calendar: October 2026 rendered as "جمادى الأولى ١٤٤٨ هـ" on the salary page and
 * printed payslips. Every Arabic date in the app goes through ARABIC_LOCALE.
 */
describe('Arabic dates use the Gregorian calendar', () => {
  it('pins the calendar and digits in the locale itself', () => {
    expect(ARABIC_LOCALE).toContain('ca-gregory');
    expect(ARABIC_LOCALE).toContain('nu-latn');
    expect(new Intl.DateTimeFormat(ARABIC_LOCALE).resolvedOptions().calendar).toBe('gregory');
    expect(uiLocale('ar')).toBe(ARABIC_LOCALE);
    expect(uiLocale('en')).toBe('en-US');
  });

  it('salary month labels are Gregorian with Western digits', () => {
    for (const { v, l } of generateMonths()) {
      expect(l).not.toContain('هـ');
      expect(l).toContain(v.slice(0, 4));
    }
  });

  it('no source file formats dates with a bare ar-SA locale', () => {
    const root = join(__dirname, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) { walk(full); continue; }
        if (!/\.(ts|tsx)$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue;
        if (/['"]ar-SA(?:-u-nu-latn)?['"]/.test(readFileSync(full, 'utf8'))) {
          offenders.push(relative(root, full));
        }
      }
    };
    for (const dir of ['app', 'modules', 'shared', 'services']) walk(join(root, dir));
    expect(offenders).toEqual([]);
  });
});
