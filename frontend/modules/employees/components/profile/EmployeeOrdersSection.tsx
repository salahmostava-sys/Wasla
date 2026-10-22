import { useState } from 'react';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { Button } from '@shared/components/ui/button';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import type { DailyOrder } from './employeeProfile.types';
import { groupOrdersByMonth } from './employeeProfile.utils';
import { ARABIC_LOCALE } from '@shared/lib/formatters';
import { useTl } from '@app/i18n/literals';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

interface EmployeeOrdersSectionProps {
  dailyOrders: DailyOrder[];
  loading: boolean;
}

export function EmployeeOrdersSection({ dailyOrders, loading }: Readonly<EmployeeOrdersSectionProps>) {
  const tl = useTl();
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const formatCount = (value: number) => new Intl.NumberFormat(lang === 'ar' ? ARABIC_LOCALE : 'en-US').format(value);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const monthlyOrders = groupOrdersByMonth(dailyOrders);
  const grandTotal = dailyOrders.reduce((sum, order) => sum + order.orders_count, 0);
  const averagePerMonth = monthlyOrders.length > 0 ? Math.round(grandTotal / monthlyOrders.length) : 0;
  const bestMonth = monthlyOrders.reduce(
    (best, month) => (month.total > best.total ? month : best),
    monthlyOrders[0],
  );

  return (
    <section
      className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6"
      aria-labelledby="employee-orders-heading"
    >
      <h3 id="employee-orders-heading" className="mb-1 font-semibold text-foreground">{t('monthlyOrders')}</h3>
      <p className="mb-5 text-xs text-muted-foreground">{t('monthlyOrdersDescription')}</p>
      {loading && <p className="text-sm text-muted-foreground" role="status">{t('loading')}</p>}
      {!loading && dailyOrders.length === 0 && (
        <TableStatusPanel
          status="empty"
          icon={<TrendingUp aria-hidden className="size-5" />}
          title={t('noOrdersForEmployee')}
          description={tl('تظهر هنا طلبات المندوب بعد إدخالها أو استيرادها من صفحة الطلبات.')}
        />
      )}
      {!loading && dailyOrders.length > 0 && bestMonth && (
        <div className="space-y-5">
          <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-primary/10 p-3 text-center">
              <dt className="mb-1 text-xs text-muted-foreground">{t('totalOrders')}</dt>
              <dd className="font-mono text-2xl font-bold text-primary">{formatCount(grandTotal)}</dd>
            </div>
            <div className="rounded-xl bg-muted/60 p-3 text-center">
              <dt className="mb-1 text-xs text-muted-foreground">{t('monthlyAverage')}</dt>
              <dd className="font-mono text-2xl font-bold text-foreground">{formatCount(averagePerMonth)}</dd>
            </div>
            <div className="rounded-xl bg-success/10 p-3 text-center">
              <dt className="mb-1 text-xs text-muted-foreground">{t('bestMonth')}</dt>
              <dd className="font-mono text-lg font-bold text-success">{formatCount(bestMonth.total)}</dd>
              <p className="text-xs text-muted-foreground">{bestMonth.label}</p>
            </div>
          </dl>

          <div className="space-y-2">
            {monthlyOrders.map((month) => {
              const isOpen = expandedMonth === month.month;
              const percentage = grandTotal > 0 ? Math.round((month.total / grandTotal) * 100) : 0;
              const detailId = `employee-orders-${month.month}`;

              return (
                <article key={month.month} className="overflow-hidden rounded-xl border border-border/40">
                  <Button
                    variant="ghost"
                    type="button"
                    className="min-h-11 h-auto w-full justify-between gap-3 rounded-none p-4 hover:bg-muted/30"
                    onClick={() => setExpandedMonth(isOpen ? null : month.month)}
                    aria-expanded={isOpen}
                    aria-controls={detailId}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {isOpen
                        ? <ChevronUp size={16} className="shrink-0 text-muted-foreground" aria-hidden />
                        : <ChevronDown size={16} className="shrink-0 text-muted-foreground" aria-hidden />}
                      <span className="shrink-0 font-semibold text-foreground">{month.label}</span>
                      <div className="flex min-w-0 flex-wrap gap-1">
                        {month.byApp.map((app) => (
                          <span
                            key={app.appName}
                            className="rounded-full px-2 py-0.5 text-xs font-medium"
                            style={app.color
                              ? { background: `${app.color}22`, color: app.color }
                              : { background: 'var(--ds-surface-container)', color: 'var(--ds-on-surface-variant)' }}
                          >
                            {app.appName}: {app.count}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="hidden items-center gap-2 md:flex" aria-label={tl('{{percentage}}% من إجمالي الطلبات', { percentage })}>
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${percentage}%` }} />
                        </div>
                        <span className="font-mono text-xs text-muted-foreground">{percentage}%</span>
                      </div>
                      <span className="font-mono text-lg font-bold text-primary">{formatCount(month.total)}</span>
                      <span className="text-xs text-muted-foreground">{t('ordersCountLabel')}</span>
                    </div>
                  </Button>

                  {isOpen && (
                    <TableScrollRegion
                      id={detailId}
                      ariaLabel={tl('تفاصيل طلبات {{label}}', { label: month.label })}
                      className="rounded-none border-x-0 border-b-0 shadow-none"
                    >
                      <table className="data-table data-table-compact w-full text-xs">
                        <thead>
                          <tr>
                            <th scope="col">{t('date')}</th>
                            <th scope="col">{t('application')}</th>
                            <th scope="col">{t('orders')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...month.days].sort((a, b) => b.date.localeCompare(a.date)).map((day) => (
                            <tr key={day.id}>
                              <td className="font-mono text-muted-foreground">{day.date}</td>
                              <td className="font-medium text-foreground">{day.apps?.name || day.app_id}</td>
                              <td className="data-table-numeric font-semibold text-primary">{day.orders_count}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-border/40 bg-muted/20 font-semibold">
                            <td colSpan={2}>{t('monthTotal', { month: month.label })}</td>
                            <td className="data-table-numeric text-primary">{month.total}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </TableScrollRegion>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
