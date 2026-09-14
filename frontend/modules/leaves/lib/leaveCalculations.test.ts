import { describe, expect, it } from 'vitest';
import {
  annualEntitlement,
  calcAccruedDays,
  calcArticle111Settlement,
  calcCarryover,
  calcLeaveDays,
  calcMonthlyAccrualRate,
  completedYearsOfService,
  countCalendarDays,
  calcDetailedTenure,
  checkLeaveEligibility,
  checkFlightTicketEligibility,
  type LeavePolicy,
} from './leaveCalculations';

/** السياسة الافتراضية المزروعة في الترحيلة — نظام العمل السعودي. */
const POLICY: LeavePolicy = {
  days_before_threshold: 21,
  days_after_threshold: 30,
  seniority_threshold_years: 5,
  max_carryover_days: null,
  carryover_expiry_months: 12,
  count_weekly_rest: true,
  extend_on_holiday: true,
};

describe('countCalendarDays', () => {
  it('يحسب اليوم الواحد كيوم', () => {
    expect(countCalendarDays('2026-08-10', '2026-08-10')).toBe(1);
  });

  it('يشمل الطرفين', () => {
    expect(countCalendarDays('2026-08-01', '2026-08-10')).toBe(10);
  });

  it('يعبر حدود الشهر والسنة', () => {
    expect(countCalendarDays('2026-12-28', '2027-01-03')).toBe(7);
  });

  it('يحسب 29 فبراير في السنة الكبيسة', () => {
    expect(countCalendarDays('2028-02-28', '2028-03-01')).toBe(3);
  });
});

describe('completedYearsOfService', () => {
  it('يعطي صفراً قبل إتمام السنة الأولى', () => {
    expect(completedYearsOfService('2026-03-15', '2027-03-14')).toBe(0);
  });

  it('يعطي سنة في يوم الذكرى بالضبط', () => {
    expect(completedYearsOfService('2026-03-15', '2027-03-15')).toBe(1);
  });

  it('لا يعد السنة قبل يوم واحد من ذكراها', () => {
    expect(completedYearsOfService('2020-06-30', '2026-06-29')).toBe(5);
    expect(completedYearsOfService('2020-06-30', '2026-06-30')).toBe(6);
  });
});

describe('annualEntitlement — عتبة الخمس سنوات (المادة 109)', () => {
  it('21 يوماً قبل إتمام 5 سنوات', () => {
    expect(annualEntitlement('2021-01-01', '2025-12-31', POLICY)).toBe(21);
  });

  it('30 يوماً في يوم الذكرى الخامسة بالضبط', () => {
    expect(annualEntitlement('2021-01-01', '2026-01-01', POLICY)).toBe(30);
  });

  it('يبقى 21 يوماً قبل الذكرى الخامسة بيوم واحد', () => {
    expect(annualEntitlement('2021-01-01', '2025-12-31', POLICY)).toBe(21);
  });
});

describe('calcMonthlyAccrualRate', () => {
  it('1.75 يوم شهرياً قبل الخمس سنوات (21 ÷ 12)', () => {
    expect(calcMonthlyAccrualRate('2024-01-01', '2026-08-01', POLICY)).toBe(1.75);
  });

  it('2.5 يوم شهرياً بعد الخمس سنوات (30 ÷ 12)', () => {
    expect(calcMonthlyAccrualRate('2018-01-01', '2026-08-01', POLICY)).toBe(2.5);
  });
});

describe('calcAccruedDays', () => {
  it('لا يقيّد استحقاقاً للشهر الجزئي الذي عُيّن فيه الموظف', () => {
    // عُيّن 15 مارس، فأول شهر يُقيَّد له هو أبريل. حتى 30 أبريل = شهر واحد فقط.
    expect(calcAccruedDays('2026-03-15', '2026-04-30', POLICY)).toBe(1.75);
  });

  it('يقيّد شهر التعيين نفسه لو كان التعيين في أول الشهر', () => {
    expect(calcAccruedDays('2026-03-01', '2026-03-31', POLICY)).toBe(1.75);
  });

  it('سنة كاملة تساوي الاستحقاق السنوي بالضبط', () => {
    // 12 شهراً من يناير حتى ديسمبر = 21 يوماً.
    expect(calcAccruedDays('2026-01-01', '2026-12-31', POLICY)).toBe(21);
  });

  it('يرفع المعدل تلقائياً عند تجاوز الخمس سنوات', () => {
    // عُيّن 2021-01-01. أول 60 شهراً (2021-01 → 2025-12) بمعدل 1.75،
    // ثم 2026-01 فصاعداً بمعدل 2.5 لأن الأقدمية بلغت 5 سنوات.
    const throughDec2025 = calcAccruedDays('2021-01-01', '2025-12-31', POLICY);
    expect(throughDec2025).toBe(round2(60 * 1.75)); // 105

    const throughJan2026 = calcAccruedDays('2021-01-01', '2026-01-31', POLICY);
    expect(round2(throughJan2026 - throughDec2025)).toBe(2.5);
  });

  it('يعطي صفراً قبل حلول أول شهر استحقاق', () => {
    expect(calcAccruedDays('2026-03-15', '2026-03-31', POLICY)).toBe(0);
  });

  it('المثال الواقعي: عُيّن 2024-03-15 والرصيد حتى 2026-08-10', () => {
    // أول شهر مقيَّد أبريل 2024. من 2024-04 حتى 2026-08 = 29 شهراً،
    // كلها قبل الخمس سنوات ⇒ 29 × 1.75 = 50.75 يوماً.
    expect(calcAccruedDays('2024-03-15', '2026-08-10', POLICY)).toBe(50.75);
  });
});

describe('calcLeaveDays — تمديد الأعياد', () => {
  const eidAlFitr = [{ start_date: '2026-03-19', end_date: '2026-03-22' }];

  it('بلا أعياد: كل الأيام تُخصم', () => {
    const result = calcLeaveDays('2026-05-01', '2026-05-10', [], POLICY);
    expect(result.calendarDays).toBe(10);
    expect(result.holidayExtensionDays).toBe(0);
    expect(result.deductedDays).toBe(10);
  });

  it('عيد الفطر داخل الإجازة يمدّدها ولا يُخصم', () => {
    // 15 يوماً تتخللها 4 أيام عيد ⇒ يُخصم 11 فقط.
    const result = calcLeaveDays('2026-03-15', '2026-03-29', eidAlFitr, POLICY);
    expect(result.calendarDays).toBe(15);
    expect(result.holidayExtensionDays).toBe(4);
    expect(result.deductedDays).toBe(11);
  });

  it('عيد خارج الفترة لا يؤثر', () => {
    const result = calcLeaveDays('2026-04-01', '2026-04-10', eidAlFitr, POLICY);
    expect(result.holidayExtensionDays).toBe(0);
    expect(result.deductedDays).toBe(10);
  });

  it('عيد يتداخل جزئياً يُحسب بالأيام المتداخلة فقط', () => {
    // الإجازة تبدأ 21 مارس ⇒ يومان فقط من العيد (21 و22) داخلها.
    const result = calcLeaveDays('2026-03-21', '2026-03-25', eidAlFitr, POLICY);
    expect(result.holidayExtensionDays).toBe(2);
    expect(result.deductedDays).toBe(3);
  });

  it('تعطيل extend_on_holiday يخصم أيام العيد', () => {
    const result = calcLeaveDays('2026-03-15', '2026-03-29', eidAlFitr, {
      ...POLICY,
      extend_on_holiday: false,
    });
    expect(result.holidayExtensionDays).toBe(0);
    expect(result.deductedDays).toBe(15);
  });
});

describe('calcLeaveDays — الراحة الأسبوعية', () => {
  it('السياسة الافتراضية تحسب الجمعة والسبت ضمن الإجازة', () => {
    // 2026-08-03 (اثنين) → 2026-08-09 (أحد) = 7 أيام تشمل جمعة وسبتاً.
    const result = calcLeaveDays('2026-08-03', '2026-08-09', [], POLICY);
    expect(result.weeklyRestDays).toBe(0);
    expect(result.deductedDays).toBe(7);
  });

  it('تعطيل count_weekly_rest يستبعد الجمعة والسبت', () => {
    const result = calcLeaveDays('2026-08-03', '2026-08-09', [], {
      ...POLICY,
      count_weekly_rest: false,
    });
    expect(result.weeklyRestDays).toBe(2);
    expect(result.deductedDays).toBe(5);
  });

  it('لا يُخصم اليوم مرتين لو كان عيداً ويوم راحة معاً', () => {
    // 2026-09-25 جمعة. نجعلها عيداً كذلك.
    const result = calcLeaveDays(
      '2026-09-21',
      '2026-09-27',
      [{ start_date: '2026-09-25', end_date: '2026-09-25' }],
      { ...POLICY, count_weekly_rest: false },
    );
    expect(result.calendarDays).toBe(7);
    expect(result.holidayExtensionDays).toBe(1);
    // السبت 26 فقط يُعد راحة — الجمعة نُسبت للعيد ولم تُحتسب مرتين.
    expect(result.weeklyRestDays).toBe(1);
    expect(result.deductedDays).toBe(5);
  });
});

describe('calcArticle111Settlement', () => {
  it('المثال المرجعي: 20 يوماً وراتب 9000 ⇒ 6000 ريال', () => {
    expect(calcArticle111Settlement(20, 9000)).toEqual({ dailyWage: 300, amount: 6000 });
  });

  it('يقسم على 30 دائماً بغض النظر عن طول الشهر', () => {
    expect(calcArticle111Settlement(1, 4500).dailyWage).toBe(150);
  });

  it('الرصيد الكسري يُحسب بدقة', () => {
    expect(calcArticle111Settlement(10.5, 6000).amount).toBe(2100);
  });

  it('الرصيد السالب يعطي مبلغاً سالباً لا صفراً — دَين على الموظف', () => {
    expect(calcArticle111Settlement(-3, 9000).amount).toBe(-900);
  });

  it('رصيد صفر يعطي صفراً', () => {
    expect(calcArticle111Settlement(0, 9000).amount).toBe(0);
  });
});

describe('calcCarryover', () => {
  it('بلا سقف: يُرحَّل الرصيد كاملاً', () => {
    expect(calcCarryover(37.5, POLICY)).toEqual({ carriedDays: 37.5, forfeitedDays: 0 });
  });

  it('يقتطع ما يتجاوز السقف ويسجله كساقط', () => {
    const policy = { ...POLICY, max_carryover_days: 21 };
    expect(calcCarryover(30, policy)).toEqual({ carriedDays: 21, forfeitedDays: 9 });
  });

  it('الرصيد المساوي للسقف يُرحَّل بالكامل', () => {
    const policy = { ...POLICY, max_carryover_days: 21 };
    expect(calcCarryover(21, policy)).toEqual({ carriedDays: 21, forfeitedDays: 0 });
  });

  it('الرصيد السالب يُرحَّل كما هو ولا يُصفَّر', () => {
    const policy = { ...POLICY, max_carryover_days: 21 };
    expect(calcCarryover(-4, policy)).toEqual({ carriedDays: -4, forfeitedDays: 0 });
  });
});

describe('calcDetailedTenure', () => {
  it('يحسب سنة و 3 أشهر بدقة', () => {
    const tenure = calcDetailedTenure('2025-06-01', '2026-09-01');
    expect(tenure.years).toBe(1);
    expect(tenure.months).toBe(3);
    expect(tenure.formattedArabic).toBe('سنة واحدة و 3 أشهر');
    expect(tenure.isProbation).toBe(false);
  });

  it('يحسب الأشهر فقط في السنة الأولى', () => {
    const tenure = calcDetailedTenure('2026-01-15', '2026-09-15');
    expect(tenure.years).toBe(0);
    expect(tenure.months).toBe(8);
    expect(tenure.formattedArabic).toBe('8 أشهر');
    expect(tenure.isProbation).toBe(false);
  });

  it('يميز فترة التجربة (أقل من 90 يوماً)', () => {
    const tenure = calcDetailedTenure('2026-08-01', '2026-09-14');
    expect(tenure.isProbation).toBe(true);
  });

  it('يتعامل مع غياب تاريخ التعيين بأمان', () => {
    const tenure = calcDetailedTenure(null);
    expect(tenure.years).toBe(0);
    expect(tenure.formattedArabic).toBe('تاريخ الانضمام غير مسجل');
  });
});

describe('checkLeaveEligibility', () => {
  it('يعطي مستحق عندما يكون الرصيد كافياً وأمضى أكثر من سنة', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2025-06-01',
      availableDays: 26.25,
      requestedDays: 21,
      asOfIso: '2026-09-01',
      policy: POLICY,
    });
    expect(verdict.isEligible).toBe(true);
    expect(verdict.status).toBe('eligible');
    expect(verdict.annualEntitlementDays).toBe(21);
    expect(verdict.shortfallDays).toBe(0);
  });

  it('يكشف الموظف الذي استنفد رصيده السنوي (رصيد صفر أو سالب بعد استخدام الإجازة)', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2024-01-01',
      availableDays: 0,
      usedDays: 21,
      requestedDays: 21,
      asOfIso: '2026-09-01',
      policy: POLICY,
    });
    expect(verdict.isEligible).toBe(false);
    expect(verdict.status).toBe('exhausted');
    expect(verdict.statusLabel).toBe('استنفد رصيده السنوي');
    expect(verdict.shortfallDays).toBe(21);
  });

  it('يميز الرصيد المصفر بسبب التصفية النقدية وفق المادة 111', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2024-01-01',
      availableDays: 0,
      usedDays: 0,
      encashedDays: 21,
      requestedDays: 21,
      asOfIso: '2026-09-01',
      policy: POLICY,
    });

    expect(verdict.isEligible).toBe(false);
    expect(verdict.status).toBe('exhausted');
    expect(verdict.statusLabel).toBe('تمت تصفية الرصيد نقداً');
    expect(verdict.message).toContain('المادة 111');
  });

  it('يميز الموظف الذي أمضى سنتين ولم يأخذ إجازة مطلقاً ولكنه بانتظار قيد الرصيد الافتتاحي', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2024-01-01',
      availableDays: 0,
      usedDays: 0,
      requestedDays: 21,
      asOfIso: '2026-09-01',
      policy: POLICY,
    });
    expect(verdict.isEligible).toBe(true);
    expect(verdict.status).toBe('eligible');
    expect(verdict.statusLabel).toBe('مستحق نظاماً (بانتظار قيد الرصيد)');
  });

  it('يكشف عدم كفاية الرصيد الجزئي (عجز بين الرصيد والمطلوب)', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2025-01-01',
      availableDays: 5,
      requestedDays: 14,
      asOfIso: '2026-09-01',
      policy: POLICY,
    });
    expect(verdict.isEligible).toBe(false);
    expect(verdict.status).toBe('insufficient');
    expect(verdict.shortfallDays).toBe(9);
  });

  it('يرفع الاستحقاق إلى 30 يوماً بعد 5 سنوات وفق المادة 109', () => {
    const verdict = checkLeaveEligibility({
      joinDateIso: '2020-01-01',
      availableDays: 30,
      requestedDays: 30,
      asOfIso: '2026-01-01',
      policy: POLICY,
    });
    expect(verdict.annualEntitlementDays).toBe(30);
    expect(verdict.monthlyAccrualRate).toBe(2.5);
  });
});

describe('checkFlightTicketEligibility', () => {
  it('مستحق لتذكرة طيران بعد إكمال الدورة التعاقدية (سنة أو سنتين)', () => {
    // دورة سنة واحدة (وفق عقد سنوي)
    const ticketAnnual = checkFlightTicketEligibility({
      joinDateIso: '2025-06-01',
      asOfIso: '2026-09-01',
      cycleYears: 1,
    });
    expect(ticketAnnual.isEligible).toBe(true);
    expect(ticketAnnual.status).toBe('eligible');
    expect(ticketAnnual.statusLabel).toBe('مستحق لتذكرة سفر');

    // دورة سنتين (الافتراضية وفق سياسة الشركة)
    const ticketBiennial = checkFlightTicketEligibility({
      joinDateIso: '2024-06-01',
      asOfIso: '2026-09-01',
      cycleYears: 2,
    });
    expect(ticketBiennial.isEligible).toBe(true);
    expect(ticketBiennial.status).toBe('eligible');
  });

  it('غير مستحق إذا لم يكمل دورة استحقاق التذكرة التعاقدية بعد', () => {
    const ticket = checkFlightTicketEligibility({
      joinDateIso: '2025-06-01',
      asOfIso: '2026-09-01',
      cycleYears: 2, // يحتاج سنتين ولديه سنة و3 أشهر
    });
    expect(ticket.isEligible).toBe(false);
    expect(ticket.status).toBe('not_eligible');
  });

  it('غير مستحق إذا صُرفت له تذكرة مؤخراً في نفس الدورة', () => {
    const ticket = checkFlightTicketEligibility({
      joinDateIso: '2024-01-01',
      lastTicketDateIso: '2026-06-01',
      asOfIso: '2026-09-01',
      cycleYears: 1,
    });
    expect(ticket.isEligible).toBe(false);
    expect(ticket.status).toBe('issued');
  });
});

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
