import { describe, expect, it } from 'vitest';
import i18n from '@app/i18n';

/**
 * The app shell's landmark names used to be written inline per language inside
 * AppSidebar. They are translation keys now, and a key that resolves to itself is a
 * landmark with no name — which is exactly what a screen reader would announce. So both
 * locales are checked here rather than through the components, whose tests run against an
 * identity `t` and can only prove the right key is asked for.
 */
const SHELL_LANDMARK_KEYS = ['sidebarRegion', 'mainNavigation', 'toggleSidebar', 'currentPagePath'] as const;

describe('i18n — app shell landmarks', () => {
  it.each(SHELL_LANDMARK_KEYS)('resolves "%s" in both locales', (key) => {
    const ar = i18n.getFixedT('ar')(key);
    const en = i18n.getFixedT('en')(key);

    expect(ar).not.toBe(key);
    expect(en).not.toBe(key);
    expect(ar).not.toBe(en);
  });
});

/**
 * These were referenced by Attendance and the employee form but never defined, and
 * `t()` returns the key when it cannot resolve one — so the screen showed
 * "bulkAttendance" and "selectedCount" as literal text. A `|| 'fallback'` next to the
 * call could not save it either, because the returned key is a truthy string.
 */
const ATTENDANCE_KEYS = [
  'bulkAttendance',
  'bulkAttendanceTitle',
  'bulkAttendanceDesc',
  'selectedCount',
  'downloadSuccess',
  'attendancePageDescription',
  'attendanceMonthlyLoadError',
  'attendanceMonthlyLoadHint',
  'noDataForMonthHint',
  'noMatchingEmployeesHint',
  'statusDaysTotal',
  'hasNote',
  'filterByApplication',
  'allApplications',
] as const;

const EMPLOYEE_FORM_KEYS = [
  'basicData',
  'residencyAndDocuments',
  'jobTitlePlaceholder',
  'telegramChatId',
  'telegramChatIdPlaceholder',
  'telegramChatIdHint',
  'selectNationality',
  'chooseFromList',
  'commercialRecordPlaceholder',
  'bankAccountIban',
  'ibanValid',
  'ibanInvalid',
  'addCity',
  'selectCity',
  'allBaseCitiesAdded',
  'noCitiesAdded',
  'removeCityNamed',
  'payslipLanguage',
  'residencyExpiryDate',
  'healthInsuranceExpiryDate',
  'licenseApplied',
  'licenseStatusField',
  'sponsorshipStatusField',
  'residencyStatusValid',
  'residencyStatusExpired',
] as const;

const COMMUNICATIONS_KEYS = [
  'communications',
  'communicationsTable',
  'communicationsPageActions',
  'communicationsSearchLabel',
  'communicationsSearchPlaceholder',
  'communicationsAddSim',
  'communicationsEditTitle',
  'communicationsDeleteTitle',
  'communicationsDeleteDescription',
  'communicationsNotes',
  'communicationsPlatforms',
  'communicationsPackageType',
  'communicationsStatus',
  'communicationsActions',
  'communicationsFiles',
] as const;

describe.each([
  ['attendance', ATTENDANCE_KEYS],
  ['employee form', EMPLOYEE_FORM_KEYS],
  ['communications', COMMUNICATIONS_KEYS],
])('i18n — %s keys', (_area, keys) => {
  it.each(keys)('resolves "%s" in both locales', (key) => {
    const ar = i18n.getFixedT('ar')(key);
    const en = i18n.getFixedT('en')(key);

    expect(ar).not.toBe(key);
    expect(en).not.toBe(key);
  });
});

describe('i18n — table integrity', () => {
  it('never resolves a key to itself in either locale', () => {
    const arTable = i18n.getResourceBundle('ar', 'translation') as Record<string, string>;
    const selfReferencing = Object.keys(arTable).filter((key) => {
      const ar = i18n.getFixedT('ar')(key);
      const en = i18n.getFixedT('en')(key);
      return ar === key || en === key;
    });

    expect(selfReferencing).toEqual([]);
  });
});
