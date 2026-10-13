import { describe, expect, it } from 'vitest';
import { checkSchemeCurve, toSchemeTierDrafts } from './schemeCurveCheck';
import type { Tier } from '@modules/salaries/types/scheme.ui.types';
import i18n from '@app/i18n';

/** شرائح «هنجر و كيتا شهر 6» كما أُدخلت: عتبة كل شريحة زيادية = بدايتها. */
const hangarKeetaAsEntered: Tier[] = [
  { from: 1, to: 299, pricePerOrder: 2, tierType: 'per_order_band' },
  { from: 300, to: 399, pricePerOrder: 3, tierType: 'per_order_band' },
  { from: 400, to: 449, pricePerOrder: 4, tierType: 'per_order_band' },
  { from: 450, to: 475, pricePerOrder: 4.5, tierType: 'per_order_band' },
  { from: 476, to: 480, pricePerOrder: 2500, tierType: 'fixed_amount' },
  { from: 481, to: 549, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 481, incrementalPrice: 5 },
  { from: 549, to: 649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 549, incrementalPrice: 6 },
  { from: 650, to: 699, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 650, incrementalPrice: 7 },
  { from: 700, to: 1649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 700, incrementalPrice: 8 },
];

/**
 * الشكل المعتمد حسب جدول العميل: 2500 مقابل أول 480 طلب، وما فوق 480 يُضرب في
 * سعر الشريحة التي يقع فيها الإجمالي، وآخر شريحة مفتوحة (700 فأكثر).
 */
const hangarKeetaCorrected: Tier[] = [
  ...hangarKeetaAsEntered.slice(0, 5),
  { from: 481, to: 549, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 5 },
  { from: 550, to: 649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 6 },
  { from: 650, to: 699, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 7 },
  { from: 700, to: 9999, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 480, incrementalPrice: 8 },
];

const salaryAt = (tiers: Tier[], orders: number): number => {
  const point = checkSchemeCurve(tiers, null, null).points.find((p) => p.orders === orders);
  if (!point) throw new Error(`لم تُفحص النقطة ${orders}`);
  return point.salary;
};

describe('checkSchemeCurve', () => {
  it('localizes overlap, gap and drop messages without changing any salary points or issue positions', () => {
    const tiers: Tier[] = [
      { from: 1, to: 300, pricePerOrder: 10, tierType: 'per_order_band' },
      { from: 300, to: 400, pricePerOrder: 1, tierType: 'per_order_band' },
      { from: 450, to: 9999, pricePerOrder: 2, tierType: 'per_order_band' },
    ];
    const arabic = checkSchemeCurve(tiers, null, null);
    const english = checkSchemeCurve(tiers, null, null, i18n.getFixedT('en'));
    expect(english.points).toEqual(arabic.points);
    expect(english.issues.map(({ kind, orders }) => ({ kind, orders })))
      .toEqual(arabic.issues.map(({ kind, orders }) => ({ kind, orders })));
    expect(english.issues.find(issue => issue.kind === 'overlap')?.message)
      .toBe('Overlap: tier 2 starts at 300 while the previous tier ends at 300. Start it at 301.');
    expect(english.issues.find(issue => issue.kind === 'gap')?.message)
      .toBe('Gap: orders from 401 to 449 fall outside all tiers; the last tier will be applied incorrectly.');
    expect(english.issues.find(issue => issue.kind === 'drop')?.message).toMatch(/^Drop at \d+ orders: salary is/);
    expect(arabic.issues.find(issue => issue.kind === 'overlap')?.message)
      .toBe('تداخل: الشريحة رقم 2 تبدأ عند 300 بينما سابقتها تنتهي عند 300. اجعل بدايتها 301.');
  });
  it('يرصد هبوط الراتب عند كل شريحة زيادية عتبتها بدايتها', () => {
    const { issues } = checkSchemeCurve(hangarKeetaAsEntered, null, null);
    const drops = issues.filter((issue) => issue.kind === 'drop');

    expect(drops.map((drop) => drop.orders)).toEqual([550, 650, 700]);
  });

  it('يرصد تداخل الشريحتين عند 549', () => {
    const { issues } = checkSchemeCurve(hangarKeetaAsEntered, null, null);
    const overlaps = issues.filter((issue) => issue.kind === 'overlap');

    expect(overlaps).toHaveLength(1);
    expect(overlaps[0].orders).toBe(549);
  });

  it('يجعل 700 طلب أقل من 699 قبل التصحيح', () => {
    expect(salaryAt(hangarKeetaAsEntered, 699)).toBe(2843);
    expect(salaryAt(hangarKeetaAsEntered, 700)).toBe(2500);
  });

  it('لا يبقي أي ملاحظة بعد تثبيت العتبة عند 480 وإزالة التداخل', () => {
    expect(checkSchemeCurve(hangarKeetaCorrected, null, null).issues).toEqual([]);
  });

  it('يعطي منحنى صاعداً بعد التصحيح', () => {
    expect(salaryAt(hangarKeetaCorrected, 480)).toBe(2500);
    expect(salaryAt(hangarKeetaCorrected, 549)).toBe(2845);
    expect(salaryAt(hangarKeetaCorrected, 550)).toBe(2920);
    expect(salaryAt(hangarKeetaCorrected, 649)).toBe(3514);
    expect(salaryAt(hangarKeetaCorrected, 650)).toBe(3690);
    expect(salaryAt(hangarKeetaCorrected, 699)).toBe(4033);
    expect(salaryAt(hangarKeetaCorrected, 700)).toBe(4260);
  });

  it('يستمر بسعر 8 بلا سقف فوق 700', () => {
    expect(salaryAt(hangarKeetaCorrected, 900)).toBe(5860);
  });

  it('يرصد الفجوة بين شريحتين غير متلاصقتين', () => {
    const withGap: Tier[] = [
      { from: 1, to: 300, pricePerOrder: 3, tierType: 'per_order_band' },
      { from: 350, to: 500, pricePerOrder: 4, tierType: 'per_order_band' },
    ];

    const gaps = checkSchemeCurve(withGap, null, null).issues.filter((issue) => issue.kind === 'gap');

    expect(gaps).toHaveLength(1);
    expect(gaps[0].orders).toBe(301);
  });

  it('يحتسب مكافأة الهدف في نقاط المعاينة', () => {
    const tiers: Tier[] = [{ from: 1, to: 9999, pricePerOrder: 5, tierType: 'per_order_band' }];

    expect(salaryAt(tiers, 1)).toBe(5);
    const withBonus = checkSchemeCurve(tiers, 1, 400).points.find((p) => p.orders === 1);
    expect(withBonus?.salary).toBe(405);
  });

  it('لا يفحص شيئاً بلا شرائح', () => {
    expect(checkSchemeCurve([], null, null)).toEqual({ points: [], issues: [] });
  });
});

describe('toSchemeTierDrafts', () => {
  it('يعيد الشريحة المفتوحة بسقف NULL ويصفّر حقول الزيادة لغير الزيادية', () => {
    const [draft] = toSchemeTierDrafts([{ from: 1, to: 9999, pricePerOrder: 5, tierType: 'per_order_band' }]);

    expect(draft).toEqual({
      from_orders: 1,
      to_orders: null,
      price_per_order: 5,
      tier_order: 1,
      tier_type: 'per_order_band',
      incremental_threshold: null,
      incremental_price: null,
    });
  });

  it('يستخدم بداية الشريحة كعتبة افتراضية — وهو مصدر الخلل الذي تكشفه المعاينة', () => {
    const [draft] = toSchemeTierDrafts([
      { from: 700, to: 1649, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalPrice: 8 },
    ]);

    expect(draft.incremental_threshold).toBe(700);
    expect(draft.incremental_price).toBe(8);
  });
});
