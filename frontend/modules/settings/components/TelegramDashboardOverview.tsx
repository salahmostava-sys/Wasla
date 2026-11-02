import { AlertTriangle, Bot, CheckCircle2, MessageSquare, Send, Users } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent } from '@shared/components/ui/card';
import { Skeleton } from '@shared/components/ui/skeleton';
import type { TelegramDashboardStats } from '@services/telegramService';
import { useTl } from '@app/i18n/literals';

interface Props {
  stats: TelegramDashboardStats | null;
  loading: boolean;
  onNavigateRequests: () => void;
}

function OverviewSkeleton() {
  const tl = useTl();
  return (
    <div className="space-y-4" aria-busy="true" aria-label={tl('جارٍ تحميل ملخص تيليجرام')}>
      <Skeleton className="h-28 w-full rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-28 rounded-xl" />)}
      </div>
    </div>
  );
}

export default function TelegramDashboardOverview({ stats, loading, onNavigateRequests }: Props) {
  const tl = useTl();
  if (loading) return <OverviewSkeleton />;

  const activeEmployees = stats?.total_active_employees ?? 0;
  const linkedEmployees = stats?.linked_telegram_employees ?? 0;
  const coveragePercent = activeEmployees > 0 ? Math.round((linkedEmployees / activeEmployees) * 100) : 0;
  const pendingRequests = stats?.pending_rider_requests ?? 0;
  const isReady = Boolean(stats?.bot_enabled && stats?.bot_configured);
  const statusText = isReady ? tl('البوت جاهز للإرسال') : tl('البوت يحتاج إعدادًا');
  const statusDescription = isReady
    ? tl('التوكن مفعّل والخدمة تعمل.')
    : !stats?.bot_configured
      ? tl('أضف توكن البوت من تبويب «البوتات والإعداد».')
      : tl('فعّل خدمة الإشعارات من المفتاح أعلى الصفحة.');

  const metrics = [
    { label: tl('المناديب المرتبطون'), value: `${linkedEmployees} / ${activeEmployees}`, detail: tl('تغطية {{coveragePercent}}%', { coveragePercent }), icon: Users },
    { label: tl('طلبات بانتظار المراجعة'), value: pendingRequests.toLocaleString('en-US'), detail: pendingRequests ? tl('تحتاج قرارًا من الإدارة') : tl('لا توجد طلبات معلقة'), icon: MessageSquare },
    { label: tl('إشعارات هذا الشهر'), value: (stats?.monthly_notifications_sent ?? 0).toLocaleString('en-US'), detail: tl('رسائل تم تسليمها'), icon: Send },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="telegram-status-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg ${isReady ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
              {isReady ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
            </div>
            <div>
              <p id="telegram-status-title" className="text-sm font-semibold text-foreground">{statusText}</p>
              <p className="mt-1 text-xs text-muted-foreground">{statusDescription}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Bot size={15} className="text-primary" />
            <span>{stats?.admin_group_configured ? tl('مجموعة الإدارة مرتبطة') : tl('مجموعة الإدارة غير مرتبطة')}</span>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-border shadow-none">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{tl('حالة الخدمة')}</p>
                <p className="mt-2 text-base font-semibold text-foreground">{isReady ? tl('مفعّلة') : tl('غير مكتملة')}</p>
              </div>
              <Bot className="size-5 text-primary" />
            </div>
          </CardContent>
        </Card>

        {metrics.map(({ label, value, detail, icon: Icon }) => (
          <Card key={label} className="border-border shadow-none">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{label}</p>
                  <p className="mt-2 text-xl font-semibold tabular-nums text-foreground">{value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
                </div>
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {pendingRequests > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-foreground">{tl('هناك {{value}} طلبًا يحتاج مراجعة', { value: pendingRequests.toLocaleString('en-US') })}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{tl('راجع طلبات المناديب قبل أن تتراكم.')}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onNavigateRequests} className="shrink-0 gap-2">
            <MessageSquare size={15} />
            {tl('فتح الطلبات')}
          </Button>
        </section>
      )}
    </div>
  );
}
