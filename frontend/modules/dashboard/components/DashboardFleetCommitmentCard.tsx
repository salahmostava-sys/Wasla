import { useState, useMemo } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Users,
  Clock,
  Activity,
  ArrowUpRight,
} from 'lucide-react';
import type { RiderPerformanceProfile } from '@modules/dashboard/lib/performanceEngine';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly monthYear: string;
  readonly riders: RiderPerformanceProfile[];
  readonly totalRegisteredEmployees: number;
  readonly activeRidersCount: number;
  readonly currentActiveDays?: number;
  readonly onRiderClick?: (riderId: string) => void;
}

type CommitmentTierKey = 'high' | 'moderate' | 'low';

interface CommitmentTierInfo {
  key: CommitmentTierKey;
  label: string;
  subLabel: string;
  colorClass: string;
  bgClass: string;
  badgeClass: string;
  icon: typeof CheckCircle2;
  riders: RiderPerformanceProfile[];
}

export function DashboardFleetCommitmentCard({
  monthYear,
  riders,
  totalRegisteredEmployees,
  activeRidersCount,
  currentActiveDays,
  onRiderClick,
}: Props) {
  const [selectedTier, setSelectedTier] = useState<CommitmentTierKey | null>(null);

  // Compute calendar and operational elapsed days
  const { elapsedDays, totalDays } = useMemo(() => {
    const parts = monthYear ? monthYear.split('-') : [];
    const year = parts.length === 2 ? Number.parseInt(parts[0], 10) : new Date().getFullYear();
    const month = parts.length === 2 ? Number.parseInt(parts[1], 10) : new Date().getMonth() + 1;
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;

    const daysInMonth = new Date(year, month, 0).getDate();
    const calendarElapsed = isCurrentMonth
      ? Math.min(daysInMonth, Math.max(1, now.getDate()))
      : daysInMonth;

    // Use currentActiveDays if provided and valid, otherwise calendar elapsed days
    const operationalDays = currentActiveDays && currentActiveDays > 0
      ? currentActiveDays
      : calendarElapsed;

    return {
      elapsedDays: operationalDays,
      totalDays: daysInMonth,
    };
  }, [monthYear, currentActiveDays]);

  // Aggregate fleet commitment stats
  const metrics = useMemo(() => {
    const workingRiders = riders.filter((r) => r.totalOrders > 0 || r.activeDays > 0);
    const effectiveWorkingCount = activeRidersCount > 0 ? activeRidersCount : workingRiders.length;

    // Total rider-days attended across all profiles
    const totalRiderDays = workingRiders.reduce((sum, r) => sum + r.activeDays, 0);

    // Average riders out on the road delivering on any given day
    const avgDailyRidersOnRoad = elapsedDays > 0
      ? Number((totalRiderDays / elapsedDays).toFixed(1))
      : 0;

    // Fleet utilization rate (% of working riders present on an average day)
    const fleetUtilizationPct = effectiveWorkingCount > 0
      ? Math.min(100, Math.round((avgDailyRidersOnRoad / effectiveWorkingCount) * 100))
      : 0;

    // Average working days per rider so far
    const avgDaysPerRider = workingRiders.length > 0
      ? Number((totalRiderDays / workingRiders.length).toFixed(1))
      : 0;

    // Classification into 3 commitment tiers
    const highTier: RiderPerformanceProfile[] = [];
    const moderateTier: RiderPerformanceProfile[] = [];
    const lowTier: RiderPerformanceProfile[] = [];

    for (const rider of workingRiders) {
      const commitmentRatio = elapsedDays > 0 ? rider.activeDays / elapsedDays : 0;
      if (commitmentRatio >= 0.75) {
        highTier.push(rider);
      } else if (commitmentRatio >= 0.40) {
        moderateTier.push(rider);
      } else {
        lowTier.push(rider);
      }
    }

    // Sort riders within each tier by activeDays descending
    highTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);
    moderateTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);
    lowTier.sort((a, b) => b.activeDays - a.activeDays || b.totalOrders - a.totalOrders);

    const tiers: Record<CommitmentTierKey, CommitmentTierInfo> = {
      high: {
        key: 'high',
        label: 'ملتزمون بدوام كامل',
        subLabel: `حضور 75% فأكثر (${Math.round(elapsedDays * 0.75)} يوم فأكثر)`,
        colorClass: 'text-emerald-600 dark:text-emerald-400',
        bgClass: 'bg-emerald-500/10 border-emerald-500/20',
        badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        icon: CheckCircle2,
        riders: highTier,
      },
      moderate: {
        key: 'moderate',
        label: 'دوام متوسط / متذبذب',
        subLabel: `حضور 40% - 74% (${Math.round(elapsedDays * 0.4)} - ${Math.round(elapsedDays * 0.74)} يوم)`,
        colorClass: 'text-amber-600 dark:text-amber-400',
        bgClass: 'bg-amber-500/10 border-amber-500/20',
        badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
        icon: Activity,
        riders: moderateTier,
      },
      low: {
        key: 'low',
        label: 'حضور متقطع / ضعيف',
        subLabel: `أقل من 40% (أقل من ${Math.round(elapsedDays * 0.4)} يوم)`,
        colorClass: 'text-rose-600 dark:text-rose-400',
        bgClass: 'bg-rose-500/10 border-rose-500/20',
        badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
        icon: AlertTriangle,
        riders: lowTier,
      },
    };

    return {
      effectiveWorkingCount,
      totalRiderDays,
      avgDailyRidersOnRoad,
      fleetUtilizationPct,
      avgDaysPerRider,
      tiers,
      workingRidersCount: workingRiders.length,
    };
  }, [riders, activeRidersCount, elapsedDays]);

  const activeTierData = selectedTier ? metrics.tiers[selectedTier] : null;

  return (
    <div className="bg-card shadow-card rounded-2xl p-5 border border-border/50 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              مؤشر فاعلية والتزام المناديب في الشهر
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              قياس التواجد الميداني الفعلي ونسبة استقرار الأسطول اليومي (من واقع طلبات الميدان)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-xl border bg-muted/40 text-foreground font-mono">
            <CalendarCheck size={13} className="text-primary" />
            {elapsedDays} من {totalDays} يوماً منقضياً
          </span>
        </div>
      </div>

      {/* 4 Core Commitment Indicators */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* 1. متوسط التواجد اليومي في الشارع */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] mb-1">
            <span className="font-semibold text-foreground">متوسط التواجد اليومي في الشارع</span>
            <Activity size={13} className="text-primary" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {metrics.avgDailyRidersOnRoad > 0 ? metrics.avgDailyRidersOnRoad : '—'}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1 font-mono">
            مندوب / يوم متواجد في الميدان
          </span>
        </div>

        {/* 2. معدل التزام واستقرار الأسطول */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>معدل التزام الأسطول</span>
            <CalendarCheck size={13} className="text-primary" />
          </div>
          <p className={`text-xl font-black font-mono ${
            metrics.fleetUtilizationPct >= 75
              ? 'text-emerald-600 dark:text-emerald-400'
              : metrics.fleetUtilizationPct >= 55
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-rose-600 dark:text-rose-400'
          }`}>
            {metrics.fleetUtilizationPct}%
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            نسبة دوام الأسطول الميداني اليومي
          </span>
        </div>

        {/* 3. المناديب الفعليون في الشهر */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>المناديب النشطون فعلياً</span>
            <Users size={13} className="text-muted-foreground" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {metrics.effectiveWorkingCount}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            من إجمالي {totalRegisteredEmployees} موظف مسجل
          </span>
        </div>

        {/* 4. متوسط أيام العمل للمندوب */}
        <div className="p-3 rounded-xl bg-muted/20 border border-border/40">
          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground mb-1">
            <span>متوسط أيام العمل</span>
            <Clock size={13} className="text-muted-foreground" />
          </div>
          <p className="text-xl font-black text-foreground font-mono">
            {metrics.avgDaysPerRider}
          </p>
          <span className="text-[10px] text-muted-foreground block mt-1">
            يوماً من أصل {elapsedDays} يوماً منقضياً
          </span>
        </div>
      </div>

      {/* Commitment Tiers Breakdown */}
      <div className="space-y-2 pt-2 border-t border-border/30">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-foreground">
            توزيع المناديب حسب درجة الالتزام والدوام
          </span>
          <span className="text-[11px] text-muted-foreground">
            اضغط على أي شريحة لاستعراض المناديب
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(Object.keys(metrics.tiers) as CommitmentTierKey[]).map((key) => {
            const tier = metrics.tiers[key];
            const count = tier.riders.length;
            const pct = metrics.workingRidersCount > 0
              ? Math.round((count / metrics.workingRidersCount) * 100)
              : 0;
            const isSelected = selectedTier === key;
            const Icon = tier.icon;

            return (
              <Button
                key={key}
                variant="ghost"
                onClick={() => setSelectedTier(isSelected ? null : key)}
                className={`p-3 rounded-xl border text-start flex flex-col justify-between items-stretch transition-all h-auto ${
                  isSelected
                    ? `${tier.bgClass} ring-2 ring-primary/40`
                    : 'bg-muted/20 border-border/40 hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2 w-full">
                  <div className="flex items-center gap-1.5">
                    <Icon size={14} className={tier.colorClass} />
                    <span className="text-xs font-bold text-foreground">{tier.label}</span>
                  </div>
                  <span className="text-xs font-black font-mono text-foreground">
                    {count} ({pct}%)
                  </span>
                </div>

                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden mb-1.5">
                  <div
                    className={`h-full rounded-full transition-all ${
                      key === 'high'
                        ? 'bg-emerald-500'
                        : key === 'moderate'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-muted-foreground w-full">
                  <span>{tier.subLabel}</span>
                  {isSelected ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </div>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Expandable Tier Rider List */}
      {activeTierData && (
        <div className="mt-3 p-3.5 rounded-xl bg-muted/30 border border-border/50 space-y-3">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <div className="flex items-center gap-2">
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border font-mono ${activeTierData.badgeClass}`}>
                {activeTierData.label} ({activeTierData.riders.length} مندوب)
              </span>
              <span className="text-[11px] text-muted-foreground">
                {activeTierData.subLabel}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedTier(null)}
              className="text-xs h-7 px-2 text-muted-foreground hover:text-foreground"
            >
              إغلاق القائمة
            </Button>
          </div>

          {activeTierData.riders.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">
              لا يوجد مناديب مسجلين في هذه الشريحة حالياً
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
              {activeTierData.riders.map((rider) => {
                const ratioPct = elapsedDays > 0
                  ? Math.round((rider.activeDays / elapsedDays) * 100)
                  : 0;

                return (
                  <div
                    key={rider.employeeId}
                    className="p-2.5 rounded-lg bg-card border border-border/40 flex items-center justify-between gap-2 hover:border-border transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <Button
                        variant="ghost"
                        onClick={() => onRiderClick?.(rider.employeeId)}
                        className="h-auto p-0 text-xs font-bold text-foreground hover:text-primary truncate block text-start justify-start w-full"
                      >
                        {rider.employeeName}
                      </Button>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5 font-mono">
                        <span>{rider.activeDays} يوم عمل ({ratioPct}%)</span>
                        <span>•</span>
                        <span>{rider.totalOrders} طلب</span>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRiderClick?.(rider.employeeId)}
                      className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-primary"
                      title="فتح بطاقة أداء المندوب"
                    >
                      <ArrowUpRight size={14} />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Operational Analytical Note */}
      <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 flex items-start gap-2.5 text-xs text-muted-foreground">
        <Info size={16} className="text-primary shrink-0 mt-0.5" />
        <div>
          <strong className="text-foreground block mb-0.5">رؤية تشغيلية لتحسين التغطية:</strong>
          <span>
            {metrics.avgDailyRidersOnRoad < metrics.effectiveWorkingCount * 0.75
              ? `يوجد تذبذب في النزول اليومي: متوسط الحضور اليومي في الشارع (${metrics.avgDailyRidersOnRoad} مندوب) يمثل ${metrics.fleetUtilizationPct}% فقط من القوة التشغيلية النشطة (${metrics.effectiveWorkingCount} مندوب). تحفيز المناديب المتذبذبين لرفع الحضور اليومي يغطي الطلبات بدون الحاجة لتعيين مناديب جدد.`
              : `الأسطول يتمتع بمعدل التزام يومي ممتاز بنسبة ${metrics.fleetUtilizationPct}%، حيث يتواجد ${metrics.avgDailyRidersOnRoad} مندوباً في الشارع يومياً في المتوسط.`}
          </span>
        </div>
      </div>
    </div>
  );
}
