import { CheckCircle, Clock, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import type { Alert } from '@shared/lib/alertsBuilder';
import { AlertCard, AlertTypeIcon } from '@modules/alerts/components/AlertCard';
import {
  ALERT_TYPE_FILTERS,
  compareAlerts,
  formatAlertDate,
  getAlertTypeFilterLabel,
  getAlertTypeLabel,
  isAlertAttentionFilter,
  isAlertSeverityFilter,
  isAlertTypeFilter,
  isAlertWorkflowFilter,
  type AlertFilters,
} from '@modules/alerts/lib/alertsViewModel';

/**
 * دفعة العرض الأولى وحجم كل «عرض المزيد». الصفحة كانت ترسم كل تنبيه نشط كبطاقة كاملة في DOM؛
 * البطاقة ثقيلة (قائمة تعريف من ستة حقول وأربعة أزرار)، فمئات التنبيهات تعني آلاف العُقد عند
 * كل تغيير فلتر. التصدير والطباعة ونسخ الملخص تبقى على كل النتائج المفلترة لا على المعروض.
 */
export const ALERTS_PAGE_SIZE = 30;

type AlertsFiltersBarProps = Readonly<{
  search: string;
  onSearchChange: (value: string) => void;
  typeFilter: AlertFilters['type'];
  onTypeFilterChange: (value: AlertFilters['type']) => void;
  severityFilter: AlertFilters['severity'];
  onSeverityFilterChange: (value: AlertFilters['severity']) => void;
  workflowFilter: AlertFilters['workflow'];
  onWorkflowFilterChange: (value: AlertFilters['workflow']) => void;
  attentionFilter: AlertFilters['attention'];
  onAttentionFilterChange: (value: AlertFilters['attention']) => void;
  commercialRecords: readonly string[];
  crFilter: string;
  onCrFilterChange: (value: string) => void;
  shownCount: number;
  totalCount: number;
  hiddenSnoozedCount: number;
  hasActiveFilters: boolean;
  onReset: () => void;
}>;

export function AlertsFiltersBar({
  search,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  severityFilter,
  onSeverityFilterChange,
  workflowFilter,
  onWorkflowFilterChange,
  attentionFilter,
  onAttentionFilterChange,
  commercialRecords,
  crFilter,
  onCrFilterChange,
  shownCount,
  totalCount,
  hiddenSnoozedCount,
  hasActiveFilters,
  onReset,
}: AlertsFiltersBarProps) {
  const { t } = useTranslation();
  return (
    <section className="bg-card border border-border/50 p-3 rounded-lg" aria-label={t('alertsFiltersLabel')}>
        <div className="flex flex-col gap-2">
          <div className="grid w-full min-w-0 gap-2 sm:grid-cols-2 xl:flex xl:items-center">
            <div className="relative min-w-0 sm:col-span-2 xl:w-44 xl:shrink-0">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label={t('alertsSearchLabel')} placeholder={t('alertsSearchPlaceholder')} className="ps-8 pe-3" inputClassName="text-start" value={search} onChange={e => onSearchChange(e.target.value)} />
            </div>
            <Select value={typeFilter} onValueChange={(value) => { if (isAlertTypeFilter(value)) onTypeFilterChange(value); }}>
              <SelectTrigger aria-label={t('alertTypeFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertTypeFilterLabel')} /></SelectTrigger>
              <SelectContent>
                {ALERT_TYPE_FILTERS.map((type) => <SelectItem key={type} value={type}>{getAlertTypeFilterLabel(type)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={severityFilter} onValueChange={(value) => { if (isAlertSeverityFilter(value)) onSeverityFilterChange(value); }}>
              <SelectTrigger aria-label={t('alertSeverityFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertSeverityFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertSeverityFilterAll')}</SelectItem>
                <SelectItem value="urgent">{t('alertSeverityUrgent')}</SelectItem>
                <SelectItem value="warning">{t('alertSeverityWarning')}</SelectItem>
                <SelectItem value="info">{t('alertSeverityInfo')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={workflowFilter} onValueChange={(value) => { if (isAlertWorkflowFilter(value)) onWorkflowFilterChange(value); }}>
              <SelectTrigger aria-label={t('alertWorkflowFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertWorkflowFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertWorkflowFilterAll')}</SelectItem>
                <SelectItem value="open">{t('openStatus')}</SelectItem>
                <SelectItem value="in_progress">{t('inProgressStatus')}</SelectItem>
                <SelectItem value="snoozed">{t('alertWorkflowSnoozed')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={attentionFilter} onValueChange={(value) => { if (isAlertAttentionFilter(value)) onAttentionFilterChange(value); }}>
              <SelectTrigger aria-label={t('alertAttentionFilterLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertAttentionFilterLabel')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('alertAttentionFilterAll')}</SelectItem>
                <SelectItem value="overdue">{t('alertAttentionOverdue')}</SelectItem>
                <SelectItem value="due_7_days">{t('alertAttentionDue7Days')}</SelectItem>
                <SelectItem value="unassigned">{t('alertAttentionUnassigned')}</SelectItem>
              </SelectContent>
            </Select>
            {commercialRecords.length > 0 && (
              <Select value={crFilter} onValueChange={onCrFilterChange}>
                <SelectTrigger aria-label={t('alertCommercialRecordLabel')} className="xl:min-w-0 xl:flex-1"><SelectValue placeholder={t('alertCommercialRecordLabel')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('alertCommercialRecordAll')}</SelectItem>
                  {commercialRecords.map((record) => <SelectItem key={record} value={record}>{record}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-1.5">
            <span role="status" aria-live="polite" aria-atomic="true" className="text-xs font-medium leading-relaxed text-foreground">
              {t('alertsFilteredCount', {
                shown: shownCount.toLocaleString('en-US'),
                total: totalCount.toLocaleString('en-US'),
              })}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
              {/* المؤجَّلات مخفية بحكم كونها مؤجَّلة — لكن الإخفاء يُعلن عن نفسه ويقدّم مدخلاً إليه. */}
              {hiddenSnoozedCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 gap-1.5 px-2 text-xs text-muted-foreground sm:h-7"
                  onClick={() => onWorkflowFilterChange('snoozed')}
                >
                  <Clock size={14} /> {t('alertsHiddenSnoozed', { count: hiddenSnoozedCount.toLocaleString('en-US') })}
                </Button>
              )}
              {hasActiveFilters && (
                <Button type="button" variant="ghost" size="sm" className="h-11 gap-1.5 px-2 text-xs sm:h-7" onClick={onReset}>
                  <X size={14} /> {t('alertsClearFilters')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>
  );
}

export function ResolvedAlertsList({ resolved }: Readonly<{ resolved: readonly Alert[] }>) {
  const { t } = useTranslation();
  if (resolved.length === 0) return null;
  return (
    <details className="rounded-lg border border-border/50 bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50">
        <CheckCircle size={16} className="text-success" />
        {t('alertsResolvedSection')}
        <span className="tabular-nums text-muted-foreground">({resolved.length.toLocaleString('en-US')})</span>
      </summary>
      <div className="max-h-96 divide-y divide-border/40 overflow-y-auto border-t border-border/40">
        {[...resolved].sort(compareAlerts).map((alert) => (
          <div key={alert.id} className="flex items-center gap-3 px-4 py-3">
            <span className="text-muted-foreground" aria-hidden="true">
              <AlertTypeIcon type={alert.type} size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{alert.entityName}</p>
              <p className="text-xs text-muted-foreground">
                {getAlertTypeLabel(alert.type)} · {formatAlertDate(alert.dueDate)}
              </p>
            </div>
            <span className="text-xs font-semibold text-success">{t('alertWorkflowResolved')}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

type AlertsListContentProps = Readonly<{
  isLoading: boolean;
  loadFailed: boolean;
  isEmpty: boolean;
  hasActiveFilters: boolean;
  onReset: () => void;
  pagedAlerts: readonly Alert[];
  totalVisible: number;
  hiddenByPagingCount: number;
  onShowMore: () => void;
  canEdit: boolean;
  onManage: (alert: Alert) => void;
  onDefer: (alert: Alert) => void;
  onResolve: (alert: Alert) => void;
}>;

export function AlertsListContent({
  isLoading,
  loadFailed,
  isEmpty,
  hasActiveFilters,
  onReset,
  pagedAlerts,
  totalVisible,
  hiddenByPagingCount,
  onShowMore,
  canEdit,
  onManage,
  onDefer,
  onResolve,
}: AlertsListContentProps) {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <div className="space-y-2" role="status" aria-busy="true" aria-label={t('alertsLoadingLabel')}>
        {[1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-28 rounded-lg border border-border/50 bg-muted/40" />
        ))}
      </div>
    );
  }
  if (loadFailed) {
    return null;
  }
  if (isEmpty) {
    return (
      <div className="bg-card border border-border/50 p-12 text-center rounded-lg">
        <CheckCircle size={40} className="mx-auto text-success mb-3" />
        <p className="font-semibold text-foreground">
          {hasActiveFilters ? t('alertsNoMatches') : t('alertsNoneActive')}
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          {hasActiveFilters ? t('alertsNoMatchesHint') : t('alertsNoneActiveHint')}
        </p>
        {hasActiveFilters && (
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onReset}>
            {t('alertsClearFilters')}
          </Button>
        )}
      </div>
    );
  }
  return (
    <>
      <ul className="space-y-3" aria-label={t('alertsListLabel')}>
        {pagedAlerts.map((alert) => (
          <li key={alert.id}>
            <AlertCard
              alert={alert}
              canEdit={canEdit}
              onManage={onManage}
              onDefer={onDefer}
              onResolve={onResolve}
            />
          </li>
        ))}
      </ul>
      {hiddenByPagingCount > 0 && (
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <Button type="button" variant="outline" size="sm" onClick={onShowMore}>
            {t('alertsShowMore', { count: Math.min(hiddenByPagingCount, ALERTS_PAGE_SIZE) })}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t('alertsShownOfTotal', { shown: pagedAlerts.length, total: totalVisible })}
          </span>
        </div>
      )}
    </>
  );
}
