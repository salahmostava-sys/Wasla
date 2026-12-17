import { expect, it } from 'vitest';
import { normalizeJobTitle, normalizeNationality } from './employeeLabels';

it('groups spelling variants without changing unrelated labels', () => {
  expect(new Set(['ميكانيكى ', 'ميكانيكي'].map(normalizeJobTitle))).toEqual(new Set(['ميكانيكي']));
  expect(new Set(['باكستانى', 'باكستاني', 'الباكستانى'].map(normalizeNationality))).toEqual(new Set(['باكستاني']));
  expect(new Set(['مصرى', 'المصري', 'اردني', 'أردني'].map(normalizeNationality))).toEqual(new Set(['مصري', 'أردني']));
  expect(normalizeNationality('أخرى')).toBe('أخرى');
  expect(normalizeJobTitle('مشرف مبنى')).toBe('مشرف مبنى');
  expect(normalizeNationality(null)).toBeNull();
});
