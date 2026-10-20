import { describe, expect, it } from 'vitest';
import {
  EMPLOYEE_TIER_IO_COLUMNS,
  EMPLOYEE_TIER_TEMPLATE_HEADERS,
  EMPLOYEE_TIER_TEMPLATE_HEADERS_EN,
  findEmployeeIdByName,
  isTierDeliveryStatusSupported,
  isTierMatrixRowEmpty,
  mapPlatformNamesToIds,
  parseTierDeliveryStatus,
  parseTierRenewalDate,
  resolveTierImportColumns,
  splitTierPlatformNames,
} from './employeeTierExcel';
import { todayISO } from './formatters';

describe('employeeTierExcel utility', () => {
  it('exports headers matching column labels', () => {
    expect(EMPLOYEE_TIER_IO_COLUMNS).toBeDefined();
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS).toHaveLength(6);
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS).toEqual([
      'رقم الشريحة',
      'المندوب',
      'نوع الباقة',
      'الحالة',
      'المنصات',
      'الملاحظات',
    ]);
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS_EN).toEqual([
      'SIM Number',
      'Rider',
      'Package Type',
      'Status',
      'Platforms',
      'Notes',
    ]);
  });

  it('accepts the new Arabic and English headers plus the legacy Arabic template', () => {
    expect(resolveTierImportColumns(EMPLOYEE_TIER_TEMPLATE_HEADERS)).toMatchObject({
      sim_number: 0,
      employee_name: 1,
      package_type: 2,
      delivery_status: 3,
      platforms: 4,
      notes: 5,
    });
    expect(resolveTierImportColumns(EMPLOYEE_TIER_TEMPLATE_HEADERS_EN)).toMatchObject({
      sim_number: 0,
      employee_name: 1,
      package_type: 2,
      delivery_status: 3,
      platforms: 4,
      notes: 5,
    });
    expect(resolveTierImportColumns([
      'رقم الشريحة',
      'اسم المندوب',
      'نوع الباقة',
      'تاريخ التجديد',
      'حالة التسليم',
      'المنصات',
    ])).toMatchObject({
      sim_number: 0,
      employee_name: 1,
      package_type: 2,
      renewal_date: 3,
      delivery_status: 4,
      platforms: 5,
    });
  });

  describe('parseTierRenewalDate', () => {
    it('returns yyyy-MM-dd string for ISO date inputs', () => {
      expect(parseTierRenewalDate('2026-07-28')).toBe('2026-07-28');
    });

    it('parses Excel serial date numbers', () => {
      // 44927 in Excel serial date corresponds to 2023-01-01
      const parsed = parseTierRenewalDate(44927);
      expect(parsed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('returns today date for empty or null inputs', () => {
      // Local calendar date — the UTC date is yesterday between 00:00 and 03:00 in Saudi time.
      const today = todayISO();
      expect(parseTierRenewalDate(null)).toBe(today);
      expect(parseTierRenewalDate(undefined)).toBe(today);
    });
  });

  describe('parseTierDeliveryStatus', () => {
    it('parses delivered statuses in Arabic and English', () => {
      expect(parseTierDeliveryStatus('delivered')).toBe('delivered');
      expect(parseTierDeliveryStatus('yes')).toBe('delivered');
      expect(parseTierDeliveryStatus('نعم')).toBe('delivered');
      expect(parseTierDeliveryStatus('مسلّمة')).toBe('delivered');
    });

    it('parses not_delivered statuses', () => {
      expect(parseTierDeliveryStatus('not_delivered')).toBe('not_delivered');
      expect(parseTierDeliveryStatus('no')).toBe('not_delivered');
      expect(parseTierDeliveryStatus('لا')).toBe('not_delivered');
      expect(parseTierDeliveryStatus('غير مسلم')).toBe('not_delivered');
      expect(parseTierDeliveryStatus('غير مسلّمة')).toBe('not_delivered');
    });

    it('distinguishes supported blank/default statuses from invalid values', () => {
      expect(isTierDeliveryStatusSupported('')).toBe(true);
      expect(isTierDeliveryStatusSupported('Not delivered')).toBe(true);
      expect(isTierDeliveryStatusSupported('غير مسلّمة')).toBe(true);
      expect(isTierDeliveryStatusSupported('maybe')).toBe(false);
    });
  });

  describe('splitTierPlatformNames', () => {
    it('splits raw string by comma, semicolon, Arabic comma, or semicolon', () => {
      expect(splitTierPlatformNames('هنقرستيشن، تويو؛ جاهز')).toEqual([
        'هنقرستيشن',
        'تويو',
        'جاهز',
      ]);
    });
  });

  describe('findEmployeeIdByName', () => {
    const employees = [
      { id: 'emp-1', name: 'أحمد محمد علي' },
      { id: 'emp-2', name: 'خالد عبد الله' },
    ];

    it('finds exact or partial name match', () => {
      expect(findEmployeeIdByName(employees, 'أحمد محمد علي')).toBe('emp-1');
      expect(findEmployeeIdByName(employees, 'أحمد')).toBe('emp-1');
      expect(findEmployeeIdByName(employees, 'غير موجود')).toBeNull();
    });
  });

  describe('mapPlatformNamesToIds', () => {
    const apps = [
      { id: 'app-1', name: 'HungerStation' },
      { id: 'app-2', name: 'ToYou' },
    ];

    it('maps case-insensitive platform names to app IDs', () => {
      const ids = mapPlatformNamesToIds(['hungerstation', 'toyou'], apps);
      expect(ids).toEqual(['app-1', 'app-2']);
    });
  });

  describe('isTierMatrixRowEmpty', () => {
    it('identifies completely empty rows', () => {
      expect(isTierMatrixRowEmpty(['', null, undefined])).toBe(true);
      expect(isTierMatrixRowEmpty(['data', null])).toBe(false);
    });
  });
});
