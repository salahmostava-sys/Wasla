import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import { Bell, X, Car, CheckCheck, FileWarning, AlertTriangle, Clock, HeartPulse, IdCard, ShieldAlert } from 'lucide-react';
import { useLanguage } from '@app/providers/LanguageContext';
import { useAuth } from '@app/providers/AuthContext';
import { useAlerts, useAlertSummary } from '@shared/hooks/useAlerts';
import { cn } from '@shared/lib/utils';
import { logError } from '@shared/lib/logger';
import { Link } from 'react-router-dom';
import type { Alert } from '@shared/lib/alertsBuilder';
import type { AlertsSummary } from '@services/alertsService';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';

const NOTIFICATION_SKELETON_KEYS = ['notif-sk-1', 'notif-sk-2', 'notif-sk-3'] as const;

/* ── Config ─────────────────────────────────────────────────── */

const TYPE_CONFIG: Record<string, {
  icon: React.ReactNode;
  colorClass: string;
  labelAr: string;
  labelEn: string;
}> = {
  residency: {
    icon: <FileWarning size={14} />,
    colorClass: 'text-destructive bg-destructive/10',
    labelAr: 'انتهاء إقامة',
    labelEn: 'Residency Expiry',
  },
  insurance: {
    icon: <ShieldAlert size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'انتهاء تأمين',
    labelEn: 'Insurance Expiry',
  },
  authorization: {
    icon: <AlertTriangle size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'انتهاء تفويض',
    labelEn: 'Authorization Expiry',
  },
  probation: {
    icon: <Clock size={14} />,
    colorClass: 'text-info bg-info/10',
    labelAr: 'انتهاء فترة التجربة',
    labelEn: 'Probation End',
  },
  health_insurance: {
    icon: <HeartPulse size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'انتهاء تأمين صحي',
    labelEn: 'Health Insurance Expiry',
  },
  driving_license: {
    icon: <IdCard size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'انتهاء رخصة قيادة',
    labelEn: 'Driving License Expiry',
  },
  vehicle_rental: {
    icon: <Car size={14} />,
    colorClass: 'text-info bg-info/10',
    labelAr: 'استحقاق إيجار مركبة',
    labelEn: 'Vehicle Rental Due',
  },
  platform_account: {
    icon: <AlertTriangle size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'انتهاء إقامة حساب منصة',
    labelEn: 'Platform Account Iqama',
  },
  employee_absconded: {
    icon: <AlertTriangle size={14} />,
    colorClass: 'text-destructive bg-destructive/10',
    labelAr: 'مندوب هارب',
    labelEn: 'Employee Absconded',
  },
  employee_terminated: {
    icon: <AlertTriangle size={14} />,
    colorClass: 'text-warning bg-warning/10',
    labelAr: 'مندوب منتهي',
    labelEn: 'Employee Terminated',
  },
};

const SEVERITY_DOT: Record<Alert['severity'], string> = {
  urgent:  'bg-destructive',
  warning: 'bg-warning',
  info:    'bg-info',
};

/* ── Helper ─────────────────────────────────────────────────── */
function daysLabel(days: number, isRTL: boolean): string {
  if (days < 0) return isRTL ? `انتهت منذ ${Math.abs(days)} يوم` : `Expired ${Math.abs(days)}d ago`;
  if (days === 0) return isRTL ? 'ينتهي اليوم' : 'Expires today';
  return isRTL ? `يتبقى ${days} يوم` : `${days}d left`;
}

/* ── Main component ─────────────────────────────────────────── */

function readDismissed(storageKey: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch (error) {
    logError('[NotificationCenter] invalid nc_dismissed in storage', error, { level: 'warn' });
    return new Set();
  }
}

function getNotificationStatus(
  active: Alert[],
  isSuccess: boolean,
  summary: AlertsSummary | undefined,
  dismissedCount: number,
) {
  const unread = isSuccess
    ? active.length
    : Math.max((summary?.unresolvedCount ?? 0) - dismissedCount, 0);
  const hasUrgent = isSuccess
    ? active.some(alert => alert.severity === 'urgent')
    : (summary?.urgentCount ?? 0) > 0;
  const hasWarning = !hasUrgent && (isSuccess
    ? active.some(alert => alert.severity === 'warning')
    : unread > 0);
  return { unread, hasUrgent, hasWarning };
}

export default function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const storageKey = user?.id ? `nc_dismissed_${user.id}` : 'nc_dismissed';

  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed(storageKey));
  const dropdownRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const { isRTL } = useLanguage();
  const {
    data: alertsData = [],
    isLoading,
    isFetching,
    isSuccess,
  } = useAlerts({ enabled: open });
  const { data: summary } = useAlertSummary();
  const alerts: Alert[] = alertsData;
  const loading = open && (isLoading || isFetching);

  // Close on outside click
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Escape closes and hands focus back to the bell — the panel was mouse-only before.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      bellRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  /* ── Active (unresolved, non-dismissed) alerts ──────────── */
  // `!a.resolved` أساسي: بدونه يعدّ الجرس المحسوم ويسرده، والعدّاد المغلق يأتي من RPC الذي
  // يستثنيه — فيقفز العدد لحظة فتح القائمة.
  const active = alerts.filter(a => !a.resolved && !dismissed.has(a.id));
  const { unread, hasUrgent, hasWarning } = getNotificationStatus(
    active,
    isSuccess,
    summary,
    dismissed.size,
  );

  const persistDismissed = (next: Set<string>) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch (error) {
      logError('[NotificationCenter] failed to persist dismissed alerts', error, { level: 'warn' });
    }
  };

  /* ── Dismiss one ─────────────────────────────────────────── */
  const dismiss = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(dismissed).add(id);
    setDismissed(next);
    persistDismissed(next);
  };

  /* ── Dismiss all ─────────────────────────────────────────── */
  const dismissAll = () => {
    const next = new Set([...dismissed, ...active.map(a => a.id)]);
    setDismissed(next);
    persistDismissed(next);
  };

  /* ── Badge color ─────────────────────────────────────────── */
  // Fill and the text drawn on it travel together: white on the amber warning
  // fill is 2.15:1, black is 9.85:1 (artifacts/contrast-tokens.mjs).
  let badgeBg = 'bg-primary text-primary-foreground';
  if (hasUrgent) {
    badgeBg = 'bg-destructive text-destructive-foreground';
  } else if (hasWarning) {
    badgeBg = 'bg-warning text-warning-foreground';
  }

  return (
    <div className="relative inline-flex items-center" ref={dropdownRef}>

      {/* ── Bell button ─────────────────────────────────────── */}
      <Button
        ref={bellRef}
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen(v => !v)}
        className="h-9 w-9 flex items-center justify-center border border-border/60 bg-card/80 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground rounded-2xl"
        title={isRTL ? 'الإشعارات' : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Bell size={17} className={cn(unread > 0 && 'text-foreground')} />
      </Button>

      {/* Badge — placed on outer container so HeroUI button overflow-hidden never clips it */}
      {unread > 0 && (
        <span
          className={cn(
            'absolute -top-1 -end-1 h-4 min-w-4 px-1 flex items-center justify-center rounded-full text-xs font-bold leading-none pointer-events-none z-10 shadow-sm ring-2 ring-background',
            badgeBg,
            hasUrgent && 'motion-safe:animate-pulse',
          )}
        >
          {unread > 9 ? '9+' : unread}
        </span>
      )}

      {/* ── Dropdown ─────────────────────────────────────────── */}
      {open && (
        <div
          role="dialog"
          aria-label={isRTL ? 'التنبيهات' : 'Alerts'}
          className={cn(
            'absolute top-10 z-50 w-80 rounded-xl border border-border bg-card shadow-2xl overflow-hidden',
            'end-0',
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <div className="flex items-center gap-2">
              <Bell size={14} className="text-primary" />
              <span className="text-sm font-semibold text-foreground">
                {isRTL ? 'التنبيهات' : 'Alerts'}
              </span>
              {unread > 0 && (
                <span className={cn('text-xs font-bold px-1.5 py-0.5 rounded-full', badgeBg)}>
                  {unread}
                </span>
              )}
            </div>
            {unread > 0 && (
              <Button type="button" variant="link" size="sm"
                onClick={dismissAll}
                className="flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <CheckCheck size={11} />
                {isRTL ? 'قراءة الكل' : 'Clear all'}
              </Button>
            )}
          </div>

          {/* List */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-border/40">
            {loading && (
              <div role="status" aria-busy="true" className="space-y-3 px-4 py-3">
                <span className="sr-only">{isRTL ? 'جاري التحميل...' : 'Loading...'}</span>
                {NOTIFICATION_SKELETON_KEYS.map((key) => (
                  <div key={key} className="flex items-start gap-3" aria-hidden="true">
                    <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && active.length === 0 && (
              <div className="py-10 flex flex-col items-center gap-2 text-muted-foreground">
                <Bell size={28} className="opacity-20" />
                <span className="text-sm">{isRTL ? 'لا توجد تنبيهات نشطة' : 'No active alerts'}</span>
              </div>
            )}

            {!loading && active.map(a => {
              const cfg = TYPE_CONFIG[a.type] || {
                icon: <Bell size={14} />,
                colorClass: 'text-muted-foreground bg-muted',
                labelAr: a.type,
                labelEn: a.type,
              };
              return (
                <div
                  key={a.id}
                  className="flex items-start gap-3 px-4 py-3 hover:bg-accent/30 transition-colors"
                >
                  {/* Severity dot */}
                  <div className="mt-1 flex-shrink-0">
                    <span className={cn('block h-2 w-2 rounded-full', SEVERITY_DOT[a.severity])} />
                  </div>

                  {/* Icon */}
                  <div className={cn('mt-0.5 flex-shrink-0 h-7 w-7 rounded-full flex items-center justify-center', cfg.colorClass)}>
                    {cfg.icon}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{a.entityName}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isRTL ? cfg.labelAr : cfg.labelEn}
                    </p>
                    <p
                      className={cn(
                        'text-xs font-medium mt-0.5',
                        a.severity === 'urgent'  && 'text-destructive',
                        a.severity === 'warning' && 'text-warning',
                        a.severity === 'info'    && 'text-info',
                      )}
                    >
                      {daysLabel(a.daysLeft, isRTL)}
                    </p>
                  </div>

                  {/* Dismiss */}
                  <Button type="button" variant="ghost" size="icon"
                    onClick={(e) => dismiss(a.id, e)}
                    className="flex-shrink-0 h-5 w-5 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors mt-0.5"
                    title={isRTL ? 'إخفاء' : 'Dismiss'}
                  >
                    <X size={10} />
                  </Button>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="border-t border-border px-4 py-2.5 bg-muted/30">
            <Link
              to="/alerts"
              onClick={() => setOpen(false)}
              className="text-xs text-primary hover:underline"
            >
              {isRTL ? 'عرض كل التنبيهات ←' : 'View all alerts →'}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
