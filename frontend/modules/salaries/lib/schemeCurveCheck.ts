import type { TFunction } from 'i18next';
import i18n from '@app/i18n';
import { salaryService } from '@services/salaryService';
import type { Tier, TierType } from '@modules/salaries/types/scheme.ui.types';

/** «إلى» بهذه القيمة أو أكثر تعني شريحة مفتوحة بلا سقف (to_orders = NULL في قاعدة البيانات). */
export const UNBOUNDED_TIER_TO = 9999;

/** كم طلباً نتقدم به داخل الشريحة المفتوحة لأخذ عينة ثانية منها. */
const OPEN_TIER_PROBE_STEP = 200;

/** سقف عدد نقاط المعاينة حتى لا تطول القائمة بلا فائدة. */
const MAX_SAMPLE_POINTS = 60;

/** صف شريحة كما سيُحفظ فعلياً — بدون scheme_id الذي يُضاف عند الإدراج. */
export type SchemeTierDraft = {
  from_orders: number;
  to_orders: number | null;
  price_per_order: number;
  tier_order: number;
  tier_type: TierType;
  incremental_threshold: number | null;
  incremental_price: number | null;
};

export type SchemeCurvePoint = {
  orders: number;
  salary: number;
  /** الراتب هنا أقل من نقطة سابقة بعدد طلبات أقل. */
  dropped: boolean;
};

export type SchemeCurveIssue = {
  kind: 'overlap' | 'gap' | 'drop';
  /** عدد الطلبات الذي تظهر عنده الملاحظة — مفتاح ثابت للعرض وللاختبار. */
  orders: number;
  message: string;
};

export type SchemeCurveReport = {
  points: SchemeCurvePoint[];
  issues: SchemeCurveIssue[];
};

/**
 * التحويل الوحيد من شرائح الواجهة إلى صفوف قاعدة البيانات.
 * المعاينة والحفظ يستخدمانه معاً حتى لا يعرض المستخدم منحنى يختلف عمّا سيُحفظ —
 * بما في ذلك الافتراض الصامت `incremental_threshold = from` حين يُترك الحقل فارغاً.
 */
export const toSchemeTierDrafts = (tiers: Tier[]): SchemeTierDraft[] =>
  tiers.map((tier, index) => ({
    from_orders: tier.from,
    to_orders: tier.to >= UNBOUNDED_TIER_TO ? null : tier.to,
    price_per_order: tier.pricePerOrder,
    tier_order: index + 1,
    tier_type: tier.tierType,
    incremental_threshold:
      tier.tierType === 'base_plus_incremental' ? tier.incrementalThreshold ?? tier.from : null,
    incremental_price:
      tier.tierType === 'base_plus_incremental' ? tier.incrementalPrice ?? 0 : null,
  }));

/**
 * نقاط الفحص: بداية كل شريحة ونهايتها وأول طلب بعدها — فأي هبوط يقع عند حدود
 * الشرائح، وأول طلب في الشريحة التالية هو المكان الذي يعيد فيه «الأساس» نفسه.
 */
const buildSamplePoints = (tiers: Tier[]): number[] => {
  const points = new Set<number>();

  for (const tier of tiers) {
    points.add(tier.from);

    if (tier.to >= UNBOUNDED_TIER_TO) {
      points.add(tier.from + OPEN_TIER_PROBE_STEP);
    } else {
      points.add(tier.to);
      points.add(tier.to + 1);
    }
  }

  return [...points]
    .filter((orders) => Number.isFinite(orders) && orders > 0)
    .sort((a, b) => a - b)
    .slice(0, MAX_SAMPLE_POINTS);
};

/** تداخل أو فجوة بين شريحتين متتاليتين — كلاهما يجعل المحرك يختار شريحة غير المقصودة. */
const buildStructureIssues = (tiers: Tier[], t: TFunction): SchemeCurveIssue[] => {
  const issues: SchemeCurveIssue[] = [];

  for (let i = 1; i < tiers.length; i += 1) {
    const previous = tiers[i - 1];
    const current = tiers[i];

    if (previous.to >= UNBOUNDED_TIER_TO) continue;

    if (current.from <= previous.to) {
      issues.push({
        kind: 'overlap',
        orders: current.from,
        message: t('formUiCurveOverlap', { tier: i + 1, from: current.from, previousTo: previous.to, suggestedFrom: previous.to + 1 }),
      });
    } else if (current.from > previous.to + 1) {
      issues.push({
        kind: 'gap',
        orders: previous.to + 1,
        message: t('formUiCurveGap', { from: previous.to + 1, to: current.from - 1 }),
      });
    }
  }

  return issues;
};

/**
 * يحسب الراتب عند حدود الشرائح بنفس دالة المحرك، ويرصد أي نقطة يقل فيها الراتب
 * رغم زيادة الطلبات — وهو ما يحدث حين تُثبَّت عتبة الزيادة على بداية كل شريحة
 * بدل نهاية النطاق الذي يغطيه المبلغ الأساسي.
 */
export const checkSchemeCurve = (
  tiers: Tier[],
  targetOrders: number | null,
  targetBonus: number | null,
  t: TFunction = i18n.getFixedT('ar'),
): SchemeCurveReport => {
  if (!tiers.length) return { points: [], issues: [] };

  const issues = buildStructureIssues(tiers, t);
  const rows = toSchemeTierDrafts(tiers);
  const points: SchemeCurvePoint[] = [];

  let previousOrders = 0;
  let previousSalary = Number.NEGATIVE_INFINITY;

  for (const orders of buildSamplePoints(tiers)) {
    const salary = salaryService.calculateTierSalary(orders, rows, targetOrders, targetBonus);
    const dropped = salary < previousSalary;

    if (dropped) {
      issues.push({
        kind: 'drop',
        orders,
        message: t('formUiCurveDrop', { orders, salary, previousOrders, previousSalary }),
      });
    }

    points.push({ orders, salary, dropped });
    previousOrders = orders;
    previousSalary = salary;
  }

  return { points, issues };
};
