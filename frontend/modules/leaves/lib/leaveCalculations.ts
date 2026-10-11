import type { LeaveTranslator } from '@modules/leaves/types/leave.types';
import { leaveText } from './leaveMessages';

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
  /** دورة استحقاق تذاكر الطيران بالسنوات وفق سياسة الشركة / العقد (منفصلة عن المادة 109). */
  flight_ticket_cycle_years?: number;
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

export interface DetailedTenure {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  totalMonths: number;
  formattedArabic: string;
  formatted: string;
  isProbation: boolean;
}

function formatYearsArabic(years: number): string | null {
  if (years === 1) return 'سنة واحدة';
  if (years === 2) return 'سنتان';
  if (years >= 3 && years <= 10) return `${years} سنوات`;
  if (years > 10) return `${years} سنة`;
  return null;
}

function formatMonthsArabic(months: number): string | null {
  if (months === 1) return 'شهر واحد';
  if (months === 2) return 'شهران';
  if (months >= 3 && months <= 10) return `${months} أشهر`;
  if (months > 10) return `${months} شهراً`;
  return null;
}

function formatDaysArabic(days: number): string {
  if (days === 0) return 'اليوم الأول';
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومان';
  if (days >= 3 && days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}

function formatTranslatedDuration(years: number, months: number, days: number, translate: LeaveTranslator): string {
  const parts = [
    years > 0 ? translate('leaveTenureYears', { count: years }) : '',
    months > 0 ? translate('leaveTenureMonths', { count: months }) : '',
  ].filter(Boolean);
  return parts.length > 0
    ? parts.join(translate('leaveDurationJoin'))
    : translate(days === 0 ? 'leaveFirstDay' : 'leaveTenureDays', { count: days });
}

function formatArabicDuration(years: number, months: number, days: number, translate?: LeaveTranslator): string {
  if (translate) return formatTranslatedDuration(years, months, days, translate);
  const parts: string[] = [];
  const yearsStr = formatYearsArabic(years);
  if (yearsStr) parts.push(yearsStr);

  const monthsStr = formatMonthsArabic(months);
  if (monthsStr) parts.push(monthsStr);

  if (parts.length === 0) {
    parts.push(formatDaysArabic(days));
  }

  return parts.join(' و ');
}

function calendarTenureParts(joinDateIso: string, asOfIso: string) {
  const [jy, jm, jd] = joinDateIso.split('-').map(Number);
  const [ay, am, ad] = asOfIso.split('-').map(Number);
  let years = ay - jy;
  let months = am - jm;
  let days = ad - jd;

  if (days < 0) {
    const prevMonthDays = new Date(ay, am - 1, 0).getDate();
    days += prevMonthDays;
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) };
}

/**
 * حساب تفصيلي لمدة الخدمة بالسنوات والأشهر والأيام مع صياغة عربية طبيعية.
 */
export function calcDetailedTenure(
  joinDateIso: string | null | undefined,
  asOfIso: string = new Date().toISOString().slice(0, 10),
  translate?: LeaveTranslator,
): DetailedTenure {
  if (!joinDateIso) {
    return {
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
      totalMonths: 0,
      formattedArabic: 'تاريخ الانضمام غير مسجل',
      formatted: leaveText(translate, 'leaveMissingJoinDate', 'تاريخ الانضمام غير مسجل'),
      isProbation: false,
    };
  }

  const startUtc = toUtcMs(joinDateIso);
  const endUtc = toUtcMs(asOfIso);

  if (endUtc < startUtc) {
    return {
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
      totalMonths: 0,
      formattedArabic: 'تاريخ التعيين في المستقبل',
      formatted: leaveText(translate, 'leaveFutureJoinDate', 'تاريخ التعيين في المستقبل'),
      isProbation: false,
    };
  }

  const totalDays = Math.floor((endUtc - startUtc) / MS_PER_DAY);

  const { years, months, days } = calendarTenureParts(joinDateIso, asOfIso);

  const totalMonths = years * 12 + months;
  const isProbation = totalDays < 90;
  const formattedArabic = formatArabicDuration(years, months, days);

  return {
    years,
    months,
    days,
    totalDays,
    totalMonths,
    formattedArabic,
    formatted: translate ? formatArabicDuration(years, months, days, translate) : formattedArabic,
    isProbation,
  };
}

export type LeaveEligibilityStatus = 'eligible' | 'exhausted' | 'insufficient' | 'probation';

export interface LeaveEligibilityVerdict {
  isEligible: boolean;
  status: LeaveEligibilityStatus;
  statusLabel: string;
  badgeClass: string;
  annualEntitlementDays: number;
  monthlyAccrualRate: number;
  tenure: DetailedTenure;
  shortfallDays: number;
  message: string;
}

/**
 * تقييم أهلية واستحقاق المندوب للإجازة وفق نظام العمل السعودي (المادة 109).
 */
type LeaveEligibilityParams = {
  joinDateIso?: string | null;
  availableDays: number;
  usedDays?: number;
  encashedDays?: number;
  requestedDays?: number;
  asOfIso?: string;
  policy: LeavePolicy;
  translate?: LeaveTranslator;
};

function normalizeLeaveEligibility(params: LeaveEligibilityParams) {
  const {
    joinDateIso,
    availableDays,
    usedDays = 0,
    encashedDays = 0,
    requestedDays = 0,
    asOfIso = new Date().toISOString().slice(0, 10),
    policy,
    translate,
  } = params;
  return { joinDateIso, availableDays, usedDays, encashedDays, requestedDays, asOfIso, policy, translate };
}

function createLeaveEligibilityContext(params: LeaveEligibilityParams) {
  const normalized = normalizeLeaveEligibility(params);
  const { joinDateIso, availableDays, requestedDays, asOfIso, policy, translate } = normalized;
  const tenure = calcDetailedTenure(joinDateIso, asOfIso, translate);
  const entitlement = joinDateIso ? annualEntitlement(joinDateIso, asOfIso, policy) : policy.days_before_threshold;
  const monthlyRate = round2(entitlement / 12);

  const targetDays = requestedDays > 0 ? requestedDays : 1;
  const shortfall = Math.max(0, round2(targetDays - availableDays));
  return { ...normalized, tenure, entitlement, monthlyRate, targetDays, shortfall };
}

type LeaveEligibilityContext = ReturnType<typeof createLeaveEligibilityContext>;

function emptyBalanceEligibility(context: LeaveEligibilityContext): LeaveEligibilityVerdict {
  const { availableDays, usedDays, encashedDays, tenure, entitlement, monthlyRate, targetDays, translate } = context;

  // 1) إذا صُرف الرصيد نقداً عند انتهاء الخدمة وفق المادة 111.
  if (encashedDays > 0) {
    return {
      isEligible: false,
      status: 'exhausted',
      statusLabel: (leaveText(translate, 'leaveEligibilityEncashed', 'تمت تصفية الرصيد نقداً')),
      badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30',
      annualEntitlementDays: entitlement,
      monthlyAccrualRate: monthlyRate,
      tenure,
      shortfallDays: targetDays,
      message: (leaveText(translate, 'leaveEligibilityEncashedMessage', `تمت تصفية رصيد الموظف وصرفه نقداً (${encashedDays} يوماً) وفق المادة 111.`, { encashed: encashedDays })),
    };
  }

  // 2) إذا كان الموظف قد أخذ إجازات سابقة فعلاً واستنفد رصيده
  if (usedDays > 0) {
    return {
      isEligible: false,
      status: 'exhausted',
      statusLabel: (leaveText(translate, 'leaveEligibilityUsed', 'استنفد رصيده السنوي')),
      badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
      annualEntitlementDays: entitlement,
      monthlyAccrualRate: monthlyRate,
      tenure,
      shortfallDays: targetDays,
      message: (leaveText(translate, 'leaveEligibilityUsedMessage', `الموظف استنفد رصيد إجازاته المتاح بعد استخدام ${usedDays} يوماً (المتاح: ${availableDays} يوم).`, { used: usedDays, available: availableDays })),
    };
  }

  // 3) إذا كان الموظف أمضى سنة أو أكثر ولم يأخذ أي إجازة في تاريخه (لم يُسجل له رصيد افتتاحي في الدفتر بعد)
  if (tenure.years >= 1) {
    return {
      isEligible: true,
      status: 'eligible',
      statusLabel: (leaveText(translate, 'leaveEligibilityUnposted', 'مستحق نظاماً (بانتظار قيد الرصيد)')),
      badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
      annualEntitlementDays: entitlement,
      monthlyAccrualRate: monthlyRate,
      tenure,
      shortfallDays: 0,
      message: (leaveText(translate, 'leaveEligibilityUnpostedMessage', `الموظف أمضى في الخدمة (${tenure.formatted}) ومستحق نظاماً لـ ${entitlement} يوماً/سنة وفق المادة 109 ولم يستهلك أي إجازة. الرصيد الدفتري 0 بانتظار إدخال الرصيد الافتتاحي.`, { tenure: tenure.formatted, annual: entitlement })),
    };
  }

  // 4) في سنته الأولى ولم يتجمع له رصيد دفتري بعد
  return {
    isEligible: false,
    status: 'exhausted',
    statusLabel: (leaveText(translate, 'leaveEligibilityNone', 'لا يوجد رصيد متاح حالياً')),
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
    annualEntitlementDays: entitlement,
    monthlyAccrualRate: monthlyRate,
    tenure,
    shortfallDays: targetDays,
    message: (leaveText(translate, 'leaveEligibilityNoneMessage', `لا يوجد رصيد متاح للموظف في الدفتر حالياً (المتاح: ${availableDays} يوم).`, { available: availableDays })),
  };

}

export function checkLeaveEligibility(params: LeaveEligibilityParams): LeaveEligibilityVerdict {
  const context = createLeaveEligibilityContext(params);
  const { availableDays, requestedDays, tenure, entitlement, monthlyRate, shortfall, translate } = context;
  if (availableDays <= 0) return emptyBalanceEligibility(context);


  // الرصيد أقل من الأيام المطلوبة
  if (shortfall > 0 && requestedDays > 0) {
    return {
      isEligible: false,
      status: 'insufficient',
      statusLabel: (leaveText(translate, 'leaveEligibilityInsufficient', 'الرصيد المتاح لا يكفي')),
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
      annualEntitlementDays: entitlement,
      monthlyAccrualRate: monthlyRate,
      tenure,
      shortfallDays: shortfall,
      message: (leaveText(translate, 'leaveEligibilityInsufficientMessage', `الرصيد المتاح حالياً (${availableDays} يوم) لا يغطي المدة المطلوبة (${requestedDays} يوم). يوجد عجز قدره ${shortfall} يوم.`, { available: availableDays, requested: requestedDays, shortfall })),
    };
  }

  // في السنة الأولى (أقل من سنة كاملة)
  if (tenure.years === 0) {
    return {
      isEligible: true,
      status: 'eligible',
      statusLabel: (leaveText(translate, 'leaveEligibilityPartial', `مستحق جزئياً (${availableDays} يوم متاح)`, { available: availableDays })),
      badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30',
      annualEntitlementDays: entitlement,
      monthlyAccrualRate: monthlyRate,
      tenure,
      shortfallDays: 0,
      message: (leaveText(translate, 'leaveEligibilityPartialMessage', `الموظف في عامه الأول (خدمة ${tenure.formatted}) وتراكم له ${availableDays} يوم متاح بمعدل ${monthlyRate} يوم/شهر.`, { tenure: tenure.formatted, available: availableDays, monthly: monthlyRate })),
    };
  }

  // أكمل سنة أو أكثر ولديه رصيد كافٍ
  return {
    isEligible: true,
    status: 'eligible',
    statusLabel: (leaveText(translate, 'leaveEligibilityFull', `مستحق نظاماً (${entitlement} يوم/سنة)`, { annual: entitlement })),
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    annualEntitlementDays: entitlement,
    monthlyAccrualRate: monthlyRate,
    tenure,
    shortfallDays: 0,
    message: (leaveText(translate, 'leaveEligibilityFullMessage', `الموظف مستحق نظاماً لإجازته السنوية وفق المادة 109 (خدمة ${tenure.formatted}، استحقاق سنوي ${entitlement} يوماً، رصيد متاح ${availableDays} يوم).`, { tenure: tenure.formatted, annual: entitlement, available: availableDays })),
  };

}

export type FlightTicketStatus = 'eligible' | 'issued' | 'not_eligible';

export interface FlightTicketEligibility {
  isEligible: boolean;
  status: FlightTicketStatus;
  statusLabel: string;
  badgeClass: string;
  cycleYears: number;
  lastTicketDate: string | null;
  message: string;
}

/**
 * تقييم استحقاق تذكرة الطيران للمندوب بناءً على دورة العقد / سياسة المنشأة وتاريخ آخر تذكرة صريحة.
 * تذاكر الطيران تخضع لسياسة المنشأة وعقد العمل وتختلف عن استحقاق أيام الإجازة المنصوص عليها بالمادة 109.
 */
type FlightTicketParams = {
  joinDateIso?: string | null;
  lastTicketDateIso?: string | null;
  cycleYears?: number;
  asOfIso?: string;
  translate?: LeaveTranslator;
};

function normalizeFlightTicket(params: FlightTicketParams) {
  const {
    joinDateIso,
    lastTicketDateIso,
    cycleYears = 2,
    translate,
    asOfIso = new Date().toISOString().slice(0, 10),
  } = params;
  return { joinDateIso, lastTicketDateIso: lastTicketDateIso ?? null, cycleYears, translate, asOfIso };
}

function recentlyIssuedTicket(lastTicketDateIso: string | null, asOfIso: string, cycleYears: number, translate?: LeaveTranslator): FlightTicketEligibility | null {
  if (!lastTicketDateIso) return null;

  const elapsedSinceTicket = calcDetailedTenure(lastTicketDateIso, asOfIso, translate);
  if (elapsedSinceTicket.years < cycleYears) {
    return {
      isEligible: false,
      status: 'issued',
      statusLabel: (leaveText(translate, 'leaveTicketRecentlyIssued', 'صُرفت مؤخراً')),
      badgeClass: 'bg-muted/80 text-muted-foreground border-border',
      cycleYears,
      lastTicketDate: lastTicketDateIso,
      message: (leaveText(translate, 'leaveTicketRecentlyIssuedMessage', `تم صرف تذكرة سفر للموظف بتاريخ ${lastTicketDateIso}. الاستحقاق القادم بعد إكمال دورة ${cycleYears} سنة وفق سياسة المنشأة / العقد.`, { date: lastTicketDateIso, years: cycleYears })),
    };
  }

  return null;
}

export function checkFlightTicketEligibility(params: FlightTicketParams): FlightTicketEligibility {
  const { joinDateIso, lastTicketDateIso, cycleYears, translate, asOfIso } = normalizeFlightTicket(params);
  if (!joinDateIso) {
    return {
      isEligible: false,
      status: 'not_eligible',
      statusLabel: (leaveText(translate, 'leaveTicketUnknown', 'غير محدد')),
      badgeClass: 'bg-muted text-muted-foreground border-border',
      cycleYears,
      lastTicketDate: null,
      message: (leaveText(translate, 'leaveTicketUnknownMessage', 'تاريخ انضمام الموظف غير مسجل.')),
    };
  }

  const tenure = calcDetailedTenure(joinDateIso, asOfIso, translate);

  // إذا صُرفت له تذكرة سابقاً
  const recentTicket = recentlyIssuedTicket(lastTicketDateIso, asOfIso, cycleYears, translate);
  if (recentTicket) return recentTicket;


  // يجب أن يكمل الموظف دورة الاستحقاق وفق العقد/السياسة
  if (tenure.years < cycleYears) {
    return {
      isEligible: false,
      status: 'not_eligible',
      statusLabel: (leaveText(translate, 'leaveTicketNotEligible', 'غير مستحق بعد')),
      badgeClass: 'bg-muted/60 text-muted-foreground border-border',
      cycleYears,
      lastTicketDate: lastTicketDateIso,
      message: (leaveText(translate, 'leaveTicketNotEligibleMessage', `الموظف لم يكمل الدورة التعاقدية لاستحقاق التذكرة (${cycleYears} سنة وفق سياسة المنشأة / العقد). مدة خدمته الحالية: ${tenure.formatted}.`, { years: cycleYears, tenure: tenure.formatted })),
    };
  }

  return {
    isEligible: true,
    status: 'eligible',
    statusLabel: (leaveText(translate, 'leaveTicketEligible', 'مستحق لتذكرة سفر')),
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
    cycleYears,
    lastTicketDate: lastTicketDateIso,
    message: (leaveText(translate, 'leaveTicketEligibleMessage', `الموظف أتم دورة الاستحقاق التعاقدية (${tenure.formatted}) ومستحق لتذكرة طيران وفق سياسة المنشأة / العقد (كل ${cycleYears} سنة).`, { tenure: tenure.formatted, years: cycleYears })),
  };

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
