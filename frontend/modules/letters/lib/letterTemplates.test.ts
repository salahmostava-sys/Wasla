import { describe, expect, it } from 'vitest';
import {
  buildLetterBody,
  LETTER_PLACEHOLDER,
  LETTER_TEMPLATES,
} from './letterTemplates';
import { LETTER_TEMPLATE_KEYS, type LetterEmployeeData, type LetterTemplateKey } from '../types/letter.types';

const company = { nameAr: 'شركة النخبة للتوصيل' };

const fullEmployee: LetterEmployeeData = {
  name: 'محمد أحمد علي',
  idNumber: '2412345678',
  nationality: 'مصري',
  jobTitle: 'مندوب توصيل',
  phone: '0551234567',
  email: 'rider@example.test',
  joinDate: '2024-02-01',
};

/** One distinctive value per field so each can be found in the body. */
function sampleFields(key: LetterTemplateKey): Record<string, string> {
  return Object.fromEntries(
    LETTER_TEMPLATES[key].fields.map((field, index) => [field.key, field.kind === 'date' ? `2026-12-1${index}` : `قيمة-${field.key}`]),
  );
}

describe('LETTER_TEMPLATES', () => {
  it('defines every template key', () => {
    expect(Object.keys(LETTER_TEMPLATES).sort()).toEqual([...LETTER_TEMPLATE_KEYS].sort());
  });

  it('addresses the email approval letter to whom it may concern', () => {
    expect(LETTER_TEMPLATES.email_approval.defaultRecipient).toBe('لمن يهمه الأمر');
  });
});

describe('buildLetterBody', () => {
  const filledKeys = LETTER_TEMPLATE_KEYS.filter((key) => key !== 'blank');

  it.each(filledKeys.filter((key) => key !== 'payment_voucher'))('%s puts the employee name, ID and every field value in the body', (key) => {
    const fields = sampleFields(key);
    const body = buildLetterBody(key, fullEmployee, fields, company);
    expect(body).toContain(fullEmployee.name);
    expect(body).toContain(fullEmployee.idNumber);
    for (const [fieldKey, value] of Object.entries(fields)) {
      if (LETTER_TEMPLATES[key].fields.find((f) => f.key === fieldKey)?.kind === 'date') continue;
      expect(body, `${key}.${fieldKey}`).toContain(value);
    }
  });

  it.each(filledKeys)('%s shows a visible placeholder instead of missing values', (key) => {
    const body = buildLetterBody(key, { name: 'سالم' }, {}, company);
    expect(body).toContain(LETTER_PLACEHOLDER);
    expect(body).not.toMatch(/undefined|null|NaN/);
  });

  it('writes the traffic authorization duration in days', () => {
    const body = buildLetterBody('traffic_authorization', fullEmployee, { durationDays: '15' }, company);
    expect(body).toContain('15');
    expect(body).toContain('يوماً');
  });

  it('formats date fields as dd/MM/yyyy', () => {
    const body = buildLetterBody('leave_start', fullEmployee, { leaveStart: '2026-12-20' }, company);
    expect(body).toContain('20/12/2026');
  });

  it('names the company in the body', () => {
    const body = buildLetterBody('email_approval', fullEmployee, { email: 'a@b.test' }, company);
    expect(body).toContain(company.nameAr);
  });

  it('returns an empty body for the blank letter', () => {
    expect(buildLetterBody('blank', fullEmployee, {}, company)).toBe('');
  });

  it('works with manual entry and no employee ID', () => {
    const body = buildLetterBody('return_to_work', { name: 'عامل يدوي' }, { returnDate: '2026-12-01' }, company);
    expect(body).toContain('عامل يدوي');
    expect(body).toContain('01/12/2026');
  });

  it('gives the absent employee a dated return deadline under the labour law', () => {
    const fields = { absenceStart: '2026-12-01', absenceDays: '5', returnDeadline: '2026-12-10' };
    const body = buildLetterBody('absence_warning', fullEmployee, fields, company);
    expect(body).toContain('01/12/2026');
    expect(body).toContain('في موعد أقصاه 10/12/2026');
    expect(body).toContain('المادة (الثمانين) من نظام العمل');
    expect(body).toContain('التوقيع بالاستلام');
  });

  it('writes every mandatory promissory note particular', () => {
    const fields = { amount: '5000', amountWords: 'خمسة آلاف', dueDate: '2027-01-31', paymentPlace: 'الرياض', issuePlace: 'جدة' };
    const body = buildLetterBody('promissory_note', fullEmployee, fields, company);
    expect(body).toContain('بموجب هذا السند لأمر شركة النخبة للتوصيل');
    expect(body).toContain('(5000) ريال سعودي');
    expect(body).toContain('فقط خمسة آلاف ريال سعودي لا غير');
    expect(body).toContain('غير معلق على أي شرط');
    expect(body).toContain('في تاريخ 31/01/2027 في مدينة الرياض');
    expect(body).toContain('حُرر هذا السند في مدينة جدة');
    expect(body).toContain('التوقيع');
  });

  it('makes a promissory note with no due date payable at sight', () => {
    const body = buildLetterBody('promissory_note', fullEmployee, { amount: '100', paymentPlace: 'جدة' }, company);
    expect(body).toContain('لدى الاطلاع في مدينة جدة');
  });

  it('has the employee alone sign the promissory note, waiver release, and violation pledge by default', () => {
    const unsigned = LETTER_TEMPLATE_KEYS.filter((key) => LETTER_TEMPLATES[key].companySigned === false);
    expect(unsigned.sort()).toEqual(['policy_violation_pledge', 'promissory_note', 'waiver_release']);
  });

  it('opens only promissory notes, payment vouchers, waivers, and violation pledges without a recipient or greeting', () => {
    const withoutGreeting = LETTER_TEMPLATE_KEYS.filter((key) => LETTER_TEMPLATES[key].defaultSalutation === '');
    expect(withoutGreeting.sort()).toEqual(['payment_voucher', 'policy_violation_pledge', 'promissory_note', 'waiver_release']);
    expect(LETTER_TEMPLATES.payment_voucher.defaultRecipient).toBe('');
    expect(LETTER_TEMPLATES.promissory_note.defaultRecipient).toBe('');
    expect(LETTER_TEMPLATES.waiver_release.defaultRecipient).toBe('');
    expect(LETTER_TEMPLATES.policy_violation_pledge.defaultRecipient).toBe('');
  });

  it('builds a payment voucher with payee, ID, amount, words, payment method and purpose', () => {
    const body = buildLetterBody('payment_voucher', fullEmployee, {
      payee: 'سالم محمد',
      payeeId: '2412345678',
      amount: '250.50',
      paymentMethod: 'بتحويل بنكي',
      purpose: 'عهدة تشغيلية',
    }, company);
    expect(body).toContain('اسم المستلم: سالم محمد');
    expect(body).toContain('رقم الإقامة / الهوية: 2412345678');
    expect(body).toContain('المبلغ: 250.50 ريال سعودي');
    expect(body).toContain('مائتان وخمسون ريال وخمسون هللة فقط لا غير');
    expect(body).toContain('طريقة الاستلام: بتحويل بنكي');
    expect(body).toContain('سبب الصرف: عهدة تشغيلية');
  });

  it('mentions the vehicle in the absconding report only when a plate is given', () => {
    const fields = { lastWorkDay: '2026-12-01', city: 'جدة', unreturnedItems: 'دراجة نارية وجوال' };
    expect(buildLetterBody('absconding_report', fullEmployee, fields, company)).not.toContain('اللوحة');
    expect(buildLetterBody('absconding_report', fullEmployee, { ...fields, plate: 'ح ك ل 4321' }, company))
      .toContain('اللوحة رقم (ح ك ل 4321)');
  });

  it('mentions the vehicle in the traffic authorization only when a plate is given', () => {
    const fields = { trafficDept: 'الرياض', purpose: 'استلام المركبة', durationDays: '7' };
    expect(buildLetterBody('traffic_authorization', fullEmployee, fields, company)).not.toContain('اللوحة');
    expect(buildLetterBody('traffic_authorization', fullEmployee, { ...fields, plate: 'أ ب ج 1234' }, company))
      .toContain('اللوحة رقم (أ ب ج 1234)');
  });

  it('builds a final settlement and full clearance letter with and without an optional payout amount', () => {
    const withoutAmount = buildLetterBody('final_settlement', fullEmployee, { lastWorkDay: '2026-12-11' }, company);
    expect(withoutAmount).toContain('11/12/2026');
    expect(withoutAmount).toContain('جميع مستحقاتي المالية والنظامية');
    expect(withoutAmount).toContain('لم يعد لي في ذمة الشركة أي مستحقات أخرى');
    expect(withoutAmount).not.toContain('مبلغ المخالصة النهائية');
    expect(withoutAmount).not.toContain('ملاحظات إضافية:');

    const withAmount = buildLetterBody('final_settlement', fullEmployee, {
      lastWorkDay: '2026-12-11',
      amount: '4500',
      paymentMethod: 'بتحويل بنكي',
      notes: 'تم تسليم العهدة بالكامل',
    }, company);
    expect(withAmount).toContain('مبلغ المخالصة النهائية وقدره (4500) ريال سعودي');
    expect(withAmount).toContain('بتحويل بنكي');
    expect(withAmount).toContain('ملاحظات إضافية: تم تسليم العهدة بالكامل.');
  });

  it('builds the waiver & release declaration and work policy violation pledge in Wasla style', () => {
    const waiver = buildLetterBody('waiver_release', fullEmployee, { waiverReason: 'تسوية ودية مقابل الأخطاء' }, company);
    expect(waiver).toContain('موضوع التنازل:');
    expect(waiver).toContain('تسوية ودية مقابل الأخطاء');
    expect(waiver).toContain('1. إبراء الذمة:');
    expect(waiver).toContain('2. عدم الملاحقة:');
    expect(waiver).toContain(company.nameAr);

    const pledge = buildLetterBody('policy_violation_pledge', fullEmployee, {
      email: 'rider@example.test',
      violationDetails: 'عدم المحافظة على ممتلكات الشركة',
    }, company);
    expect(pledge).toContain('rider@example.test');
    expect(pledge).toContain('عدم المحافظة على ممتلكات الشركة');
    expect(pledge).toContain('(15) يوماً متصلة أو (30) يوماً متقطعة');
    expect(pledge).toContain('البريد الإلكتروني / الواتساب / العنوان الوطني');
  });
});
