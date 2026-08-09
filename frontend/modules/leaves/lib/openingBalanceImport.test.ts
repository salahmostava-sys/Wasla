import { describe, expect, it } from 'vitest';
import {
  buildOpeningBalanceTemplateRows,
  OPENING_BALANCE_HEADERS,
  parseOpeningBalanceMatrix,
} from './openingBalanceImport';

const HEADERS = OPENING_BALANCE_HEADERS;

describe('buildOpeningBalanceTemplateRows', () => {
  it('يضع العناوين ثم كل موظف بخانة رصيد فارغة', () => {
    expect(buildOpeningBalanceTemplateRows([{ name: 'أحمد' }, { name: 'خالد' }])).toEqual([
      HEADERS,
      ['أحمد', ''],
      ['خالد', ''],
    ]);
  });
});

describe('parseOpeningBalanceMatrix', () => {
  it('يقرأ الصفوف الصحيحة', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', 12], ['خالد', 7.5]]);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      { name: 'أحمد', days: 12, row: 2 },
      { name: 'خالد', days: 7.5, row: 3 },
    ]);
  });

  it('يجد صف العناوين حتى لو سبقته أسطر عنوان أو فراغ', () => {
    const result = parseOpeningBalanceMatrix([
      ['تقرير أرصدة الإجازات'],
      [],
      HEADERS,
      ['أحمد', 12],
    ]);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([{ name: 'أحمد', days: 12, row: 4 }]);
  });

  it('يقبل عناوين بديلة', () => {
    const result = parseOpeningBalanceMatrix([['المندوب', 'الرصيد'], ['أحمد', 3]]);
    expect(result.rows).toEqual([{ name: 'أحمد', days: 3, row: 2 }]);
  });

  it('يقبل الرصيد السالب — إجازة أُخذت سلفاً دَين حقيقي لا يُصفَّر', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', -4]]);
    expect(result.errors).toEqual([]);
    expect(result.rows[0].days).toBe(-4);
  });

  it('يتجاهل الصفوف بلا اسم بلا اعتراض', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['', 5], ['أحمد', 12]]);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([{ name: 'أحمد', days: 12, row: 3 }]);
  });

  it('يبلّغ عن القيمة غير الرقمية ويستبعد صفها فقط', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', 'كتير'], ['خالد', 7]]);
    expect(result.rows).toEqual([{ name: 'خالد', days: 7, row: 3 }]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('صف 2');
  });

  it('يبلّغ عن الرصيد الفارغ', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', '']]);
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toContain('الرصيد فارغ');
  });

  it('يرفض القيمة المتجاوزة للحد المعقول — خانة عشرية في غير موضعها', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', 1200]]);
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toContain('يتجاوز الحد المعقول');
  });

  it('يمسك الاسم المكرر ويشير إلى صفه الأول', () => {
    // الفهرس الفريد في الدفتر يرفض الدفعة كاملة على هذا، فالإمساك به هنا هو
    // الفرق بين رسالة واضحة وفشل مبهم للاستيراد كله.
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد', 12], ['أحمد', 5]]);
    expect(result.rows).toEqual([{ name: 'أحمد', days: 12, row: 2 }]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('مكرر');
    expect(result.errors[0]).toContain('صف 2');
  });

  it('يوحّد المسافات في الأسماء قبل مقارنة التكرار', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['أحمد  علي', 12], ['أحمد علي', 5]]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('مكرر');
  });

  it('يشرح سبب الرفض عندما لا تُعرف الأعمدة', () => {
    const result = parseOpeningBalanceMatrix([['عمود', 'آخر'], ['أحمد', 12]]);
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toContain('تعذّر التعرف على الأعمدة');
  });

  it('يعترض على الملف الفارغ', () => {
    expect(parseOpeningBalanceMatrix([]).errors[0]).toContain('الملف فارغ');
    expect(parseOpeningBalanceMatrix([HEADERS]).errors[0]).toContain('الملف فارغ');
  });

  it('يبلّغ عندما لا يحتوي الملف على أي اسم', () => {
    const result = parseOpeningBalanceMatrix([HEADERS, ['', ''], ['', '']]);
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toContain('لا توجد صفوف');
  });
});
