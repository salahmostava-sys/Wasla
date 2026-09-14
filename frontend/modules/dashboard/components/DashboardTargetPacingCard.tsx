import {
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface Props {
  readonly monthYear: string;
  readonly totalOrders: number;
  readonly totalTargetOrders: number;
  readonly dailyRunRate: number;
  readonly projectedOrders: number | null;
}

interface TimelineData {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  remainingOrders: number;
  requiredDailyRunRate: number;
  expectedOrdersToDate: number;
  paceGap: number;
  calendarProgressPct: number;
  targetProgressPct: number;
}

function calculatePacingTimeline(
  monthYear: string,
  totalOrders: number,
  totalTargetOrders: number,
): TimelineData {
  const parts = monthYear ? monthYear.split('-') : [];
  const year = parts.length === 2 ? Number.parseInt(parts[0], 10) : new Date().getFullYear();
  const month = parts.length === 2 ? Number.parseInt(parts[1], 10) : new Date().getMonth() + 1;
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;

  const totalDays = new Date(year, month, 0).getDate();
  const elapsedDays = isCurrentMonth ? Math.min(totalDays, Math.max(1, now.getDate())) : totalDays;
  const remainingDays = isCurrentMonth ? Math.max(0, totalDays - elapsedDays) : 0;
  const remainingOrders = Math.max(0, totalTargetOrders - totalOrders);

  const requiredDailyRunRate = remainingDays > 0 ? remainingOrders / remainingDays : 0;
  const expectedOrdersToDate = totalDays > 0 ? Math.round((totalTargetOrders / totalDays) * elapsedDays) : 0;
  const paceGap = totalOrders - expectedOrdersToDate;
  const calendarProgressPct = totalDays > 0 ? Math.round((elapsedDays / totalDays) * 100) : 100;
  const targetProgressPct = totalTargetOrders > 0
    ? Math.min(100, Math.round((totalOrders / totalTargetOrders) * 100))
    : 0;

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingOrders,
    requiredDailyRunRate,
    expectedOrdersToDate,
    paceGap,
    calendarProgressPct,
    targetProgressPct,
  };
}

interface PacingStateParams {
  totalTargetOrders: number;
  totalOrders: number;
  remainingDays: number;
  paceGap: number;
  dailyRunRate: number;
  requiredDailyRunRate: number;
}

function determinePacingState({
  totalTargetOrders,
  totalOrders,
  remainingDays,
  paceGap,
  dailyRunRate,
  requiredDailyRunRate,
}: PacingStateParams) {
  if (totalTargetOrders <= 0) {
    return {
      label: 'لم يُحدد مستهدف لهذا الشهر',
      variant: 'neutral',
      icon: Target,
      detail: 'يرجى ضبط مستهدفات المنصات لحساب وتيرة الإنجاز بدقة',
    };
  }
  if (totalOrders >= totalTargetOrders) {
    return {
      label: 'تم تحقيق المستهدف بالكامل',
      variant: 'success',
      icon: CheckCircle2,
      detail: `تجاوز الأسطول الهدف بنسبة ${((totalOrders / totalTargetOrders) * 100).toFixed(0)}%`,
    };
  }
  if (remainingDays === 0) {
    return {
      label: 'انتهت الفترة الزمنية للشهر',
      variant: 'neutral',
      icon: Clock,
      detail: `تم إنجاز ${totalOrders.toLocaleString('en-US')} من أصل ${totalTargetOrders.toLocaleString('en-US')} طلب`,
    };
  }
  if (paceGap >= 0) {
    return {
      label: `متقدم على الجدول الزمني (+${paceGap.toLocaleString('en-US')} طلب)`,
      variant: 'ahead',
      icon: TrendingUp,
      detail: `الوتيرة الحالية (${dailyRunRate.toFixed(1)} طلب/يوم) تسبق المطلوب (${requiredDailyRunRate.toFixed(1)} طلب/يوم)`,
    };
  }
  return {
    label: `متأخر عن الجدول الزمني (${paceGap.toLocaleString('en-US')} طلب)`,
    variant: 'behind',
    icon: TrendingDown,
    detail: `تحتاج لرفع الوتيرة إلى ${requiredDailyRunRate.toFixed(1)} طلب/يوم لتغطية العجز قبل نهاية الشهر`,
  };
}

export function DashboardTargetPacingCard({
  monthYear,
  totalOrders,
  totalTargetOrders,
  dailyRunRate,
  projectedOrders,
}: Props) {
  const timeline = calculatePacingTimeline(monthYear, totalOrders, totalTargetOrders);
  const {
    totalDays,
    elapsedDays,
    remainingDays,
    remainingOrders,
    requiredDailyRunRate,
    calendarProgressPct,
    targetProgressPct,
  } = timeline;

  const pacingState = determinePacingState({
    totalTargetOrders,
    totalOrders,
    remainingDays,
    paceGap: timeline.paceGap,
    dailyRunRate,
    requiredDailyRunRate,
  });

  const StateIcon = pacingState.icon;
  const isAhead = pacingState.variant === 'ahead' || pacingState.variant === 'success';
  const isBehind = pacingState.variant === 'behind';

  return (
    <div className="bg-card shadow-card rounded-2xl p-5 border border-border/50 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className={`p-2 rounded-xl shrink-0 ${isAhead ? 'bg-emerald-500/10 text-emerald-600' : isBehind ? 'bg-amber-500/10 text-amber-600' : 'bg-primary/10 text-primary'}`}>
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              مؤشر وتيرة الهدف والتشغيل المتبقي (Target Pacing)
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {pacingState.detail}
            </p>
          </div>
        </div>

        {totalTargetOrders > 0 && (
          <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-xl self-start sm:self-center shrink-0 border font-mono ${
            isAhead
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              : isBehind
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                : 'bg-muted text-muted-foreground border-border'
          }`}>
            <StateIcon size={14} />
            {pacingState.label}
          </span>
        )}
      </div>

      {/* Grid of 4 Key Pacing Signals */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* 1. المعدل اليومي المطلوب لتحقيق الهدف */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] mb-1">
            <span className="font-semibold text-foreground">المعدل اليومي المطلوب لتحقيق الهدف</span>
            <Target size={13} className="text-primary" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {requiredDailyRunRate > 0 ? requiredDailyRunRate.toFixed(1) : '—'}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1 font-mono">
            {requiredDailyRunRate > 0
              ? `${remainingOrders.toLocaleString('en-US')} طلب متبقٍ ÷ ${remainingDays} يوم`
              : 'تم تحقيق الهدف أو انتهى الشهر'}
          </span>
        </div>

        {/* 2. المعدل اليومي الفعلي */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>المعدل اليومي الفعلي</span>
            {dailyRunRate >= requiredDailyRunRate && requiredDailyRunRate > 0 ? (
              <TrendingUp size={13} className="text-emerald-600" />
            ) : (
              <TrendingDown size={13} className="text-amber-600" />
            )}
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {dailyRunRate.toFixed(1)}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            طلب / يوم منجز حالياً
          </span>
        </div>

        {/* 3. الطلبات المتبقية */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>الطلبات المتبقية</span>
            <Clock size={13} className="text-muted-foreground" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {remainingOrders.toLocaleString('en-US')}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            من إجمالي {totalTargetOrders.toLocaleString('en-US')} طلب
          </span>
        </div>

        {/* 4. الأيام المتبقية في الشهر */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>الأيام المتبقية</span>
            <Calendar size={13} className="text-muted-foreground" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {remainingDays}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            أيام متبقية (منقضٍ {elapsedDays} من {totalDays})
          </span>
        </div>
      </div>

      {/* Dual Progress Bars: Time Elapsed vs Target Achieved */}
      {totalTargetOrders > 0 && (
        <div className="pt-2 border-t border-border/30 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Target size={13} className="text-primary" />
                نسبة إنجاز طلبات المستهدف
              </span>
              <span className="font-bold text-foreground font-mono">
                {targetProgressPct}% ({totalOrders.toLocaleString('en-US')} / {totalTargetOrders.toLocaleString('en-US')})
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${isAhead ? 'bg-emerald-500' : 'bg-primary'}`}
                style={{ width: `${targetProgressPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Calendar size={13} className="text-muted-foreground" />
                نسبة الأيام المنقضية من الشهر
              </span>
              <span className="font-bold text-muted-foreground font-mono">
                {calendarProgressPct}% ({elapsedDays} / {totalDays} يوماً)
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-muted-foreground/40 h-full rounded-full transition-all duration-500"
                style={{ width: `${calendarProgressPct}%` }}
              />
            </div>
          </div>

          {projectedOrders !== null && (
            <p className="text-[11px] text-muted-foreground pt-1 flex items-center gap-1.5">
              <span>التوقع بنهاية الشهر الحالي:</span>
              <strong className="text-foreground font-mono">{projectedOrders.toLocaleString('en-US')} طلب</strong>
              <span>({((projectedOrders / (totalTargetOrders || 1)) * 100).toFixed(0)}% من المستهدف)</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
