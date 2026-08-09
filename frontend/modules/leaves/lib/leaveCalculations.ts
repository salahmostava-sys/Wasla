/**
 * حسابات الإجازات وفق نظام العمل السعودي.
 *
 * دوال خالصة بلا أي وصول لقاعدة البيانات أو الشبكة — كل المنطق النظامي هنا في
 * مكان واحد قابل للاختبار، لأن الخطأ في أي منها يساوي دفعاً خاطئاً لموظف أو
 * موقفاً ضعيفاً في نزاع عمالي.
 *
 * حساب التواريخ يتم بحساب UTC صريح (`Date.UTC`) لا بـ `new Date('YYYY-MM-DD')`:
 * الأخير يُفسَّر كمنتصف ليل UTC فيصير في التوقيت المحلي اليوم السابق أحياناً،
 * وهو ما يُنقص يوماً من إجازة حقيقية.
 */

export type LeavePolicy = {
  /** أيام الاستحقاق السنوي قبل بلوغ حد الأقدمية — المادة 109: 21 يوماً. */
  days_before_threshold: number;
  /** أيام الاستحقاق بعد بلوغ حد الأقدمية — المادة 109: 30 يوماً. */
  days_after_threshold: number;
  /** سنوات الخدمة المتصلة التي يقفز عندها الاستحقاق — المادة 109: 5 سنوات. */
  seniority_threshold_years: number;
  /** سقف الترحيل للسنة التالية، أو null لبلا سقف — المادة 110. */
  max_carryover_days: number | null;
  carryover_expiry_months: number;
  /** هل تُحسب الراحة الأسبوعية الواقعة داخل الإجازة ضمن أيامها. */
  count_weekly_rest: boolean;
  /** هل تُمدَّد الإجازة بأيام الأعياد التي تتخللها — اللائحة التنفيذية. */
  extend_on_holiday: boolean;
};

export type HolidayRange = {
  start_date: string;
  end_date: string;
};

export type LeaveDaysBreakdown = {
  /** طول الفترة كاملة بالأيام التقويمية. */
  calendarDays: number;
  /** أيام أعياد وقعت داخل الفترة فلا تُخصم من الرصيد. */
  holidayExtensionDays: number;
  /** أيام راحة أسبوعية استُبعدت (صفر عندما تكون السياسة تحسبها). */
  weeklyRestDays: number;
  /** ما يُخصم فعلاً من رصيد الموظف. */
  deductedDays: number;
};

/** أيام الأسبوع التي تُعد راحة أسبوعية في السعودية: الجمعة والسبت. */
const WEEKEND_DAYS = new Set([5, 6]);

const MS_PER_DAY = 86_400_000;

/** يحوّل 'YYYY-MM-DD' إلى ملي ثانية UTC — بلا أي تأثير للمنطقة الزمنية. */
function toUtcMs(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** عدد الأيام التقويمية شاملاً الطرفين. */
export function countCalendarDays(startIso: string, endIso: string): number {
  return Math.floor((toUtcMs(endIso) - toUtcMs(startIso)) / MS_PER_DAY) + 1;
}

/**
 * سنوات الخدمة المكتملة في تاريخ معيّن. يقارن الشهر واليوم صراحةً بدل القسمة
 * على 365.25، حتى يقع الانتقال إلى شريحة الأقدمية في تاريخ الذكرى بالضبط.
 */
export function completedYearsOfService(joinDateIso: string, asOfIso: string): number {
  const [jy, jm, jd] = joinDateIso.split('-').map(Number);
  const [ay, am, ad] = asOfIso.split('-').map(Number);
  let years = ay - jy;
  if (am < jm || (am === jm && ad < jd)) years -= 1;
  return Math.max(0, years);
}

/** الاستحقاق السنوي المنطبق في تاريخ معيّن — 21 أو 30 يوماً. */
export function annualEntitlement(
  joinDateIso: string,
  asOfIso: string,
  policy: LeavePolicy,
): number {
  return completedYearsOfService(joinDateIso, asOfIso) >= policy.seniority_threshold_years
    ? policy.days_after_threshold
    : policy.days_before_threshold;
}

/**
 * ما يُضاف للرصيد عن شهر واحد. يُقرَّب إلى منزلتين ليطابق ما تكتبه
 * `accrue_monthly_leave()` في الدفتر بالضبط — بدون التقريب نفسه تختلف نتيجة
 * التحقق عن الرصيد الفعلي بكسور تتراكم عبر السنين.
 */
export function calcMonthlyAccrualRate(
  joinDateIso: string,
  monthStartIso: string,
  policy: LeavePolicy,
): number {
  return round2(annualEntitlement(joinDateIso, monthStartIso, policy) / 12);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** أول شهر يُقيَّد له استحقاق: الشهر التالي لشهر التعيين ما لم يكن التعيين في أوله. */
function firstAccrualMonthIso(joinDateIso: string): string {
  const [year, month, day] = joinDateIso.split('-').map(Number);
  if (day === 1) return `${year}-${String(month).padStart(2, '0')}-01`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
}

/**
 * إجمالي الاستحقاق المتراكم الذي *يُفترض* أن يحتويه الدفتر حتى تاريخ معيّن.
 *
 * الغرض الأساسي منها هو المطابقة: مقارنة ناتجها بمجموع حركات `accrual` الفعلية
 * تكشف شهراً فات فيه تشغيل المهمة الشهرية — وهو عطل صامت لا يظهر في أي مكان
 * آخر ولا يُلاحَظ إلا عند التصفية النهائية حين يكون قد فات أوانه.
 *
 * الشهر الجزئي الذي عُيّن فيه الموظف لا يُقيَّد له استحقاق (ما لم يكن التعيين في
 * أول الشهر)، تطابقاً مع قاعدة `accrue_monthly_leave()`. الفارق الصغير الناتج
 * يُعوَّض عبر الرصيد الافتتاحي عند إدخال الموظف للنظام.
 */
export function calcAccruedDays(
  joinDateIso: string,
  asOfIso: string,
  policy: LeavePolicy,
): number {
  const asOfMs = toUtcMs(asOfIso);
  let total = 0;

  let [year, month] = firstAccrualMonthIso(joinDateIso).split('-').map(Number);

  for (;;) {
    const monthStartIso = `${year}-${String(month).padStart(2, '0')}-01`;
    if (toUtcMs(monthStartIso) > asOfMs) break;
    total += calcMonthlyAccrualRate(joinDateIso, monthStartIso, policy);
    if (month === 12) {
      month = 1;
      year += 1;
    } else {
      month += 1;
    }
  }

  return round2(total);
}

function buildHolidayDaySet(holidays: HolidayRange[]): Set<string> {
  const days = new Set<string>();
  holidays.forEach(({ start_date, end_date }) => {
    for (let ms = toUtcMs(start_date); ms <= toUtcMs(end_date); ms += MS_PER_DAY) {
      days.add(toIso(ms));
    }
  });
  return days;
}

/**
 * يفصل فترة الإجازة إلى ما يُخصم وما لا يُخصم.
 *
 * أيام العيد التي تتخلل الإجازة تُمدّدها ولا تُخصم (اللائحة التنفيذية)، لذلك
 * `deductedDays` أقل من `calendarDays`. اليوم الواحد يُستبعد مرة واحدة فقط حتى
 * لو كان عيداً ويوم راحة معاً — يُنسب للعيد أولاً، وإلا خُصم مرتين من فترة واحدة.
 */
export function calcLeaveDays(
  startIso: string,
  endIso: string,
  holidays: HolidayRange[],
  policy: LeavePolicy,
): LeaveDaysBreakdown {
  const calendarDays = countCalendarDays(startIso, endIso);
  const holidayDays = policy.extend_on_holiday ? buildHolidayDaySet(holidays) : new Set<string>();

  let holidayExtensionDays = 0;
  let weeklyRestDays = 0;

  for (let ms = toUtcMs(startIso); ms <= toUtcMs(endIso); ms += MS_PER_DAY) {
    if (holidayDays.has(toIso(ms))) {
      holidayExtensionDays += 1;
      continue;
    }
    if (!policy.count_weekly_rest && WEEKEND_DAYS.has(new Date(ms).getUTCDay())) {
      weeklyRestDays += 1;
    }
  }

  return {
    calendarDays,
    holidayExtensionDays,
    weeklyRestDays,
    deductedDays: calendarDays - holidayExtensionDays - weeklyRestDays,
  };
}

export type Article111Settlement = {
  /** الأجر اليومي = آخر راتب شهري ÷ 30. */
  dailyWage: number;
  /** المبلغ المستحق عن الرصيد المتبقي. */
  amount: number;
};

/**
 * بدل الإجازة المستحق عند انتهاء الخدمة — المادة 111.
 *
 * الرصيد يأتي من الدفتر ولا يُعاد حسابه هنا: الدفتر يحوي التسويات والتصحيحات
 * التي لا يمكن لأي معادلة استنتاجها. الرصيد السالب (إجازة مأخوذة سلفاً) يُرد
 * كمبلغ سالب لا كصفر، لأنه دَين فعلي على الموظف تجري مقاصته في التصفية.
 */
export function calcArticle111Settlement(
  balanceDays: number,
  lastMonthlySalary: number,
): Article111Settlement {
  const dailyWage = round2(lastMonthlySalary / 30);
  return { dailyWage, amount: round2(balanceDays * dailyWage) };
}

export type CarryoverResult = {
  /** ما يُرحَّل فعلاً للسنة التالية. */
  carriedDays: number;
  /** ما يسقط لتجاوزه السقف. */
  forfeitedDays: number;
};

/**
 * توزيع رصيد آخر السنة بين المرحَّل والساقط وفق سقف السياسة (المادة 110).
 * الرصيد السالب يُرحَّل كما هو ولا يُصفَّر — تصفيره يمحو ديناً حقيقياً على الموظف.
 */
export function calcCarryover(closingBalanceDays: number, policy: LeavePolicy): CarryoverResult {
  if (policy.max_carryover_days === null || closingBalanceDays <= policy.max_carryover_days) {
    return { carriedDays: round2(closingBalanceDays), forfeitedDays: 0 };
  }
  return {
    carriedDays: round2(policy.max_carryover_days),
    forfeitedDays: round2(closingBalanceDays - policy.max_carryover_days),
  };
}
