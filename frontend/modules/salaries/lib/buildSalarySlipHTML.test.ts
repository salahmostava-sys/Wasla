import { describe, expect, it } from 'vitest';
import { buildSalarySlipHTML, type BuildSalarySlipOptions } from './buildSalarySlipHTML';
import { tradeRegisterToBranding } from '@shared/lib/documentBranding';

const slipOptions: BuildSalarySlipOptions = {
  employee: {
    name: 'أحسن علي محمد أمير',
    nationalId: '2599208333',
    jobTitle: 'مندوب توصيل',
    city: 'جدة',
    month: 'سبتمبر 2026',
    status: 'pending',
    paymentMethod: 'نقدي',
  },
  fields: [
    { key: 'name', label: 'الاسم', value: 'أحسن علي محمد أمير', type: 'info' },
    { key: 'nationalId', label: 'رقم الهوية', value: '2599208333', type: 'info' },
    { key: 'city', label: 'المدينة', value: 'جدة', type: 'info' },
    { key: 'month', label: 'الشهر', value: 'سبتمبر 2026', type: 'info' },
    { key: 'status', label: 'الحالة', value: 'معلّق', type: 'info' },
    { key: 'baseSalary', label: 'إجمالي مستحقات المنصات', value: 96, type: 'earning' },
    { key: 'totalEarnings', label: 'إجمالي المستحقات', value: 96, type: 'total' },
    { key: 'netSalary', label: 'صافي الراتب', value: 96, type: 'net' },
  ],
  platforms: [
    { name: 'كيتا', orders: 35, salary: 70 },
    { name: 'هنقر', orders: 13, salary: 26 },
  ],
};

describe('buildSalarySlipHTML', () => {
  it('shows the employee name once in the visible salary slip', () => {
    const html = buildSalarySlipHTML(slipOptions);
    const visibleBody = html.slice(html.indexOf('<body'));

    expect(visibleBody.match(/أحسن علي محمد أمير/gu)).toHaveLength(1);
    expect(visibleBody.match(/إجمالي المستحقات/gu)).toHaveLength(1);
  });

  it('centers the monthly salary title in the document header', () => {
    const html = buildSalarySlipHTML(slipOptions);

    expect(html).toMatch(/\.document-title\{[^}]*text-align:center/u);
  });

  it('uses establishment branding even when a stored template row contains legacy HTML fields', () => {
    const legacyTemplate = {
      header_html: '<strong>قالب الرواتب الرسمي</strong>',
      footer_html: 'نهاية القالب',
      selected_columns: ['name', 'nationalId', 'netSalary'],
    };
    const html = buildSalarySlipHTML({
      ...slipOptions,
      branding: tradeRegisterToBranding({ name: 'شركة الاختبار', cr_number: '12345678', address: 'جدة، السعودية' }),
      template: legacyTemplate,
    });

    expect(html).toContain('شركة الاختبار');
    expect(html).toContain('12345678');
    expect(html).not.toContain('قالب الرواتب الرسمي');
    expect(html).toContain('جدة، السعودية');
    expect(html).not.toContain('نهاية القالب');
    expect(html).toContain('2599208333');
    expect(html).toContain('صافي الراتب');
    expect(html).not.toContain('تفاصيل منصات التوصيل');
    expect(html).not.toContain('المدينة');
  });

  it('maps the template platform total option to the generated base salary field', () => {
    const html = buildSalarySlipHTML({
      ...slipOptions,
      template: { selected_columns: ['platformTotal'] },
    });

    expect(html).toContain('إجمالي مستحقات المنصات');
  });

  it('shows the transferred amount once, separately from earnings', () => {
    const html = buildSalarySlipHTML({
      ...slipOptions,
      fields: [...slipOptions.fields, { key: 'transfer', label: 'المبلغ المحوّل', value: 60, type: 'total' }],
    });

    expect(html.match(/المبلغ المحوّل/gu)).toHaveLength(1);
    expect(html.indexOf('المبلغ المحوّل')).toBeGreaterThan(html.indexOf('الصرف والتحويل'));
  });

  it('keeps each deduction label above its own amount when many deductions are selected', () => {
    const deductions = Array.from({ length: 8 }, (_, index) => ({
      key: `deduction-${index}`,
      label: index === 0 ? 'قسط السلفة' : `خصم ${index}`,
      value: 125 + index,
      type: 'deduction' as const,
    }));
    const html = buildSalarySlipHTML({ ...slipOptions, fields: [...slipOptions.fields, ...deductions] });
    const document = new DOMParser().parseFromString(html, 'text/html');
    const deductionGroup = [...document.querySelectorAll('section')].find(
      (section) => section.querySelector('h2')?.textContent === 'المستقطعات',
    );
    const entries = [...(deductionGroup?.querySelectorAll('dl > div') ?? [])];

    expect(entries).toHaveLength(8);
    expect([...entries[0].children].map((element) => [element.tagName, element.textContent?.trim()]))
      .toEqual([['DT', 'قسط السلفة'], ['DD', '- 125 ر.س']]);
  });
});
