import { describe, expect, it } from 'vitest';
import {
  EMPLOYEE_TIER_IO_COLUMNS,
  EMPLOYEE_TIER_TEMPLATE_HEADERS,
  findEmployeeIdByName,
  isTierMatrixRowEmpty,
  mapPlatformNamesToIds,
  parseTierDeliveryStatus,
  parseTierRenewalDate,
  splitTierPlatformNames,
} from './employeeTierExcel';

describe('employeeTierExcel utility', () => {
  it('exports headers matching column labels', () => {
    expect(EMPLOYEE_TIER_IO_COLUMNS).toBeDefined();
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS).toHaveLength(6);
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS).toContain('رقم الشريحة');
    expect(EMPLOYEE_TIER_TEMPLATE_HEADERS).toContain('اسم المندوب');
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
      const today = new Date().toISOString().slice(0, 10);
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
