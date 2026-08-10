import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearFuelFailure,
  clearImportFailure,
  readFuelFailure,
  readImportFailure,
  recordFuelFailure,
  recordImportFailure,
} from './lastImportError';

describe('lastImportError', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('يحفظ السبب ويسترجعه — هذا ما ينجو من إعادة تحميل الصفحة', () => {
    recordImportFailure('km', 'permission denied for table vehicle_mileage_daily');

    // قراءة جديدة تماماً، كما لو كانت الصفحة قد أُعيد تحميلها وفُقدت حالة React.
    const restored = readImportFailure();
    expect(restored?.message).toBe('permission denied for table vehicle_mileage_daily');
    expect(restored?.metric).toBe('km');
  });

  it('يسجّل وقت الفشل حتى يُعرف أنه يخص المحاولة الأخيرة', () => {
    recordImportFailure('fuel', 'خطأ ما');
    expect(Number.isNaN(Date.parse(readImportFailure()!.at))).toBe(false);
  });

  it('المحاولة الجديدة تحل محل القديمة ولا تتراكم', () => {
    recordImportFailure('km', 'الخطأ الأول');
    recordImportFailure('km', 'الخطأ الثاني');
    expect(readImportFailure()?.message).toBe('الخطأ الثاني');
  });

  it('يرجع null عندما لا يوجد فشل مسجَّل', () => {
    expect(readImportFailure()).toBeNull();
  });

  it('clearImportFailure يمسح السبب', () => {
    recordImportFailure('km', 'خطأ');
    clearImportFailure();
    expect(readImportFailure()).toBeNull();
  });

  it('المحتوى التالف يُعامل كغياب رسالة ولا يرمي استثناءً', () => {
    sessionStorage.setItem('fuel_import_last_error', '{ليس JSON صالحاً');
    expect(readImportFailure()).toBeNull();
  });

  it('JSON صالح بلا رسالة نصية يُرفض', () => {
    sessionStorage.setItem('fuel_import_last_error', JSON.stringify({ at: '2026-08-10' }));
    expect(readImportFailure()).toBeNull();
  });

  it('منع التخزين لا يرمي استثناءً — لا يجوز أن يحجب فشلُ التسجيل الخطأَ الأصلي', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(() => recordImportFailure('km', 'خطأ')).not.toThrow();
  });
});

describe('lastFuelFailure — export scope', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('ينجو سبب فشل التصدير من إعادة تحميل الصفحة — وهي عين المشكلة المبلَّغ عنها', () => {
    recordFuelFailure('export', 'Failed to fetch dynamically imported module', { staleVersion: true });

    const restored = readFuelFailure('export');
    expect(restored?.message).toBe('Failed to fetch dynamically imported module');
    expect(restored?.staleVersion).toBe(true);
  });

  it('الاستيراد والتصدير لا يدهس أحدهما رسالة الآخر', () => {
    recordImportFailure('km', 'سبب فشل الاستيراد');
    recordFuelFailure('export', 'سبب فشل التصدير');

    expect(readImportFailure()?.message).toBe('سبب فشل الاستيراد');
    expect(readFuelFailure('export')?.message).toBe('سبب فشل التصدير');

    clearFuelFailure('export');
    expect(readFuelFailure('export')).toBeNull();
    expect(readImportFailure()?.message).toBe('سبب فشل الاستيراد');
  });

  it('يرجع null عندما لا يوجد فشل تصدير مسجَّل', () => {
    expect(readFuelFailure('export')).toBeNull();
  });
});
