import { NATIONALITIES } from '@modules/employees/components/profile/employeeProfile.utils';

/** Spelling-insensitive key: alef forms unified, final yaa unified, no leading «ال». */
const spellingKey = (value: string) =>
  value.replace(/^ال/u, '').replace(/[أإآ]/gu, 'ا').replace(/ى$/u, 'ي');

const NATIONALITY_BY_KEY = new Map(NATIONALITIES.map((nationality) => [spellingKey(nationality), nationality]));

export function normalizeJobTitle(value?: string | null) {
  return value?.trim().replace(/^ميكانيك[يى]$/u, 'ميكانيكي') || null;
}

/** Maps spelling variants of a listed nationality to its canonical form; anything else is kept as typed. */
export function normalizeNationality(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return NATIONALITY_BY_KEY.get(spellingKey(trimmed)) ?? trimmed;
}
