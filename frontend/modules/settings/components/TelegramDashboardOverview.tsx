import React from 'react';
import { Bot, Users, Clock, Send, CheckCircle2, AlertTriangle, ShieldCheck, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@shared/components/ui/card';
import type { TelegramDashboardStats } from '@services/telegramService';

interface Props {
  stats: TelegramDashboardStats | null;
  loading: boolean;
  onNavigateRequests: () => void;
}

export default function TelegramDashboardOverview({ stats, loading, onNavigateRequests }: Props) {
  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="h-32 bg-gray-100 dark:bg-gray-800" />
        ))}
      </div>
    );
  }

  const coveragePercent = stats?.total_active_employees
    ? Math.round((stats.linked_telegram_employees / stats.total_active_employees) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Bot & Webhook Status */}
        <Card className="border-l-4 border-l-emerald-500 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">حالة النظام والبوت</CardTitle>
            <Bot className="h-5 w-5 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span className={`inline-block h-3 w-3 rounded-full ${stats?.bot_enabled ? 'bg-emerald-500 animate-ping' : 'bg-red-500'}`} />
              <span className="text-2xl font-bold">
                {stats?.bot_enabled ? 'مفعّل ونشط' : 'متوقف'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats?.bot_configured ? 'التوكن مربوط بنجاح' : 'التوكن غير مأمن'}
            </p>
          </CardContent>
        </Card>

        {/* Telegram Rider Coverage */}
        <Card className="border-l-4 border-l-blue-500 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">نسبة تغطية المندوبين</CardTitle>
            <Users className="h-5 w-5 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{coveragePercent}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats?.linked_telegram_employees ?? 0} من أصل {stats?.total_active_employees ?? 0} مندوب نشط
            </p>
          </CardContent>
        </Card>

        {/* Pending Requests */}
        <Card 
          onClick={onNavigateRequests}
          className={`border-l-4 cursor-pointer transition-all ${
            (stats?.pending_rider_requests ?? 0) > 0 
              ? 'border-l-amber-500 bg-amber-50/30 dark:bg-amber-950/20 hover:bg-amber-100/40' 
              : 'border-l-gray-300'
          }`}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">طلبات تنتظر الاعتماد</CardTitle>
            <Clock className="h-5 w-5 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {stats?.pending_rider_requests ?? 0}
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-300 font-medium mt-1">
              اضغط لإدارة واعتمد الطلبات 👈
            </p>
          </CardContent>
        </Card>

        {/* Monthly Notifications */}
        <Card className="border-l-4 border-l-purple-500 shadow-sm hover:shadow-md transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">إشعارات الشهر</CardTitle>
            <Send className="h-5 w-5 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats?.monthly_notifications_sent ?? 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              رسالة تم تسليمها بنجاح هذا الشهر
            </p>
          </CardContent>
        </Card>
      </div>

      {/* System Quick Diagnostics Banner */}
      <Card className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white shadow-lg border-0">
        <CardContent className="p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/10 rounded-xl backdrop-blur-sm">
              <Zap className="h-7 w-7 text-amber-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold">مركز التحكم التفاعلي بالخدمة الذاتية</h3>
              <p className="text-sm text-slate-300">
                يمكن للمندوبين رفع الأعطال بالصور، طلبات الحضور، وتحديث الآيبان عبر البوت مع المعالجة اللحظية من لوحة التحكم أو التليجرام.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="h-4 w-4" /> Webhook 200 OK
            </span>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
              stats?.admin_group_configured
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
            }`}>
              {stats?.admin_group_configured ? 'جروب الإدارة متصل' : 'جروب الإدارة غير مربوط'}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
