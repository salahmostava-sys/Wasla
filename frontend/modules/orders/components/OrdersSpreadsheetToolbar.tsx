import type React from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Save,
  Loader2,
  Trash2,
  Send,
  Package,
  Clock3,
  RefreshCw,
  MoreHorizontal,
  Check,
  LockKeyhole,
  Unlock,
  Lightbulb,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { TableToolbar } from '@shared/components/table/TableToolbar';
import { OrdersMonthNavigator } from '@modules/orders/components/OrdersMonthNavigator';
import { cn } from '@shared/lib/utils';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import type { App } from '@modules/orders/types';
import type { WorkType } from '@shared/types/shifts';

const getWorkTypeMeta = (workType?: WorkType | null) => {
  if (workType === 'shift') {
    return { icon: Clock3, titleKey: 'ordersWorkTypeShiftTitle' };
  }
  if (workType === 'hybrid') {
    return { icon: RefreshCw, titleKey: 'ordersWorkTypeHybridTitle' };
  }
  return { icon: Package, titleKey: 'ordersWorkTypeOrdersTitle' };
};

type Props = Readonly<{
  appColorsList: AppColorData[];
  apps: App[];
  monthLabelText?: string;
  search: string;
  onSearchChange: (v: string) => void;
  monthGrandTotal: number;
  allPlatformsGrandTotal: number;
  monthDailyAvg: number;
  filteredEmployeesCount: number;
  activeRidersCount?: number;
  recordedDaysCount?: number;
  platformFilter: string;
  onPlatformFilter: (id: string) => void;
  platformOrderTotals: Record<string, number>;
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  onExport: () => void;
  onTemplate: () => void;
  onImportFile: (file: File) => void;
  onPrint: () => void;
  onSave: () => void;
  onLockMonth: () => void;
  onBulkDelete: () => void;
  canEdit: boolean;
  canShowSave: boolean;
  canShowLock: boolean;
  saving: boolean;
  lockingMonth: boolean;
  isMonthLocked: boolean;
  onOpenTelegramSend?: () => void;
  actionsContainer?: HTMLElement | null;
}>;

export function OrdersSpreadsheetToolbar(props: Readonly<Props>) {
  const {
    appColorsList,
    apps,
    monthLabelText,
    search,
    onSearchChange,
    monthGrandTotal,
    allPlatformsGrandTotal,
    monthDailyAvg,
    filteredEmployeesCount,
    activeRidersCount,
    recordedDaysCount,
    platformFilter,
    onPlatformFilter,
    platformOrderTotals,
    onPrevMonth,
    onNextMonth,
    onExport,
    onTemplate,
    onImportFile,
    onPrint,
    onSave,
    onLockMonth,
    onBulkDelete,
    canEdit,
    canShowSave,
    canShowLock,
    saving,
    lockingMonth,
    isMonthLocked,
    onOpenTelegramSend,
    actionsContainer,
  } = props;
  const { t } = useTranslation();

  const prioritizedApps = platformFilter === 'all'
    ? apps
    : [...apps.filter((app) => app.id === platformFilter), ...apps.filter((app) => app.id !== platformFilter)];
  const visiblePlatformApps = prioritizedApps.slice(0, 4);
  const overflowPlatformApps = prioritizedApps.slice(4);
  const activePlatform = platformFilter === 'all' ? undefined : apps.find((a) => a.id === platformFilter);
  // The month the grid is showing was passed in but never rendered, so the page
  // gave no on-screen answer to "which month am I editing?".
  const showMonthNavigator = Boolean(monthLabelText && onPrevMonth && onNextMonth);
  const toolbarActions = (
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2 ms-auto md:flex-nowrap">
      <FileActionsMenu
        onExport={onExport}
        onDownloadTemplate={onTemplate}
        onImportFile={onImportFile}
        onPrint={onPrint}
        hideImport={!canEdit || isMonthLocked}
        extraMenuItems={
          canEdit && !isMonthLocked ? (
            <DropdownMenuItem onClick={onBulkDelete} className="flex flex-row items-center gap-2 text-start justify-start text-destructive focus:text-destructive cursor-pointer">
              <Trash2 size={14} className="shrink-0" aria-hidden />
              <span>{t('ordersBulkDelete')}</span>
            </DropdownMenuItem>
          ) : null
        }
      />

      {onOpenTelegramSend && (
        <Button
          size="sm"
          variant="outline"
          onClick={onOpenTelegramSend}
          className="h-9 gap-1.5 px-3 text-xs font-medium rounded-lg border border-info/30 text-info bg-info/5 hover:bg-info/10 shadow-2xs transition-colors"
          title={t('ordersSendTitle')}
        >
          <Send size={13} aria-hidden />
          <span>{t('ordersSendAction')}</span>
        </Button>
      )}
      {canShowSave && (
        <Button size="sm" className="h-9 gap-1.5 px-3.5 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs transition-colors" onClick={onSave} disabled={saving}>
          {saving ? (
            <>
              <Loader2 size={13} className="animate-spin" aria-hidden /> {t('saving')}
            </>
          ) : (
            <>
              <Save size={13} aria-hidden /> {t('save')}
            </>
          )}
        </Button>
      )}
      {isMonthLocked && canEdit && (
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-1.5 px-3 text-xs font-medium rounded-lg text-success border border-success/40 bg-success/5 hover:bg-success/10 shadow-2xs transition-colors"
          onClick={onLockMonth}
          disabled={lockingMonth}
        >
          {lockingMonth ? (
            <>
              <Loader2 size={13} className="animate-spin" aria-hidden /> {t('ordersUnlockingMonth')}
            </>
          ) : (
            <><Unlock size={14} aria-hidden /> {t('ordersUnlockMonth')}</>
          )}
        </Button>
      )}
      {canShowLock && (
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-1.5 px-3 text-xs font-medium rounded-lg text-warning border border-warning/40 bg-warning/5 hover:bg-warning/10 shadow-2xs transition-colors"
          onClick={onLockMonth}
          disabled={lockingMonth}
        >
          {lockingMonth ? (
            <>
              <Loader2 size={13} className="animate-spin" aria-hidden /> {t('ordersLockingMonth')}
            </>
          ) : (
            <><LockKeyhole size={14} aria-hidden /> {t('ordersLockMonth')}</>
          )}
        </Button>
      )}
    </div>
  );
  const placedToolbarActions = actionsContainer === undefined
    ? toolbarActions
    : actionsContainer && createPortal(toolbarActions, actionsContainer);

  return (
    <TableToolbar
      ariaLabel={t('ordersToolbarLabel')}
      className="flex flex-row flex-wrap items-center gap-x-2 gap-y-2 p-0 flex-shrink-0 xl:flex-nowrap"
    >
      {showMonthNavigator && (
        <OrdersMonthNavigator
          compact
          label={monthLabelText as string}
          onPrev={onPrevMonth as () => void}
          onNext={onNextMonth as () => void}
        />
      )}

      <div className="relative w-full min-w-[160px] sm:w-52 sm:flex-none">
        <Search
          size={14}
          className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          aria-hidden
        />
        <Input
          name="orders-employee-search"
          type="search"
          aria-label={t('ordersSearchRiderLabel')}
          placeholder={t('ordersSearchRiderPlaceholder')}
          className="h-9 ps-8 pe-3 text-xs rounded-lg border-border/80 bg-card shadow-2xs"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="h-9 inline-flex items-center gap-2.5 sm:gap-3 rounded-lg border border-border/80 bg-card px-3 text-xs shadow-2xs shrink-0">
        <span className="whitespace-nowrap">
          <span className="text-muted-foreground">{t('ordersTotalOrdersLabel')}</span>{' '}
          <span className="font-bold tabular-nums text-foreground">{monthGrandTotal.toLocaleString('en-US')}</span>
          <span className="text-muted-foreground ms-0.5 text-xs"> {t('ordersUnitShort')}</span>
        </span>
        <span className="hidden sm:inline h-3.5 w-px bg-border/80" aria-hidden />
        <span className="whitespace-nowrap">
          <span className="text-muted-foreground" title={recordedDaysCount ? t('ordersDailyAvgHint', { days: recordedDaysCount }) : undefined}>{t('ordersMonthlyAvgLabel')}</span>{' '}
          <span className="font-semibold tabular-nums text-foreground">{monthDailyAvg.toLocaleString('en-US')}</span>
          <span className="text-muted-foreground ms-0.5 text-xs"> {t('ordersPerDayShort')}</span>
        </span>
        <span className="h-3.5 w-px bg-border/80" aria-hidden />
        <span className="whitespace-nowrap">
          <span className="text-muted-foreground">{t('ordersRidersLabel')}</span>{' '}
          <span className="font-semibold tabular-nums text-foreground">
            {activeRidersCount === undefined
              ? filteredEmployeesCount
              : t('ordersActiveOfTotal', { active: activeRidersCount, total: filteredEmployeesCount })}
          </span>
        </span>
        {activePlatform && (
          <>
            <span className="h-3.5 w-px bg-border/80" aria-hidden />
            <span className="text-primary font-medium truncate max-w-[7rem]">
              {activePlatform.name}
            </span>
          </>
        )}
      </div>

      {apps.length > 0 && (
        <>
          <span className="hidden lg:inline text-border/80 mx-0.5 select-none" aria-hidden>|</span>
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full lg:max-w-[min(100%,42rem)] xl:flex-1 xl:flex-nowrap xl:overflow-x-auto py-0.5">
            <span className="text-xs font-medium text-muted-foreground shrink-0">{t('ordersPlatformsLabel')}</span>
            <span className="hidden xl:inline text-xs text-muted-foreground/80 shrink-0">
              {t('ordersWorkTypeLegend')}
            </span>
            <Button variant="ghost"
              type="button"
              onClick={() => onPlatformFilter('all')}
              aria-pressed={platformFilter === 'all'}
              className={cn(
                'h-8 px-2.5 rounded-full text-xs font-medium border transition-colors leading-normal shrink-0 shadow-2xs',
                platformFilter === 'all'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border/80 hover:border-primary/50 hover:text-foreground hover:bg-muted/50',
              )}
            >
              {t('all')} ({allPlatformsGrandTotal.toLocaleString('en-US')})
            </Button>
            {visiblePlatformApps.map((app) => {
              const count = platformOrderTotals[app.id] ?? 0;
              const active = platformFilter === app.id;
              const c = getAppColor(appColorsList, app.name);
              const meta = getWorkTypeMeta(app.work_type);
              const WorkTypeIcon = meta.icon;
              return (
                <Button variant="ghost"
                  type="button"
                  key={app.id}
                  onClick={() => onPlatformFilter(active ? 'all' : app.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex h-8 items-center gap-1.5 px-2.5 rounded-full text-xs font-medium border transition-colors max-w-[160px] leading-normal shadow-2xs',
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-muted-foreground border-border/80 hover:border-primary/50 hover:text-foreground hover:bg-muted/50',
                  )}
                  style={active ? { backgroundColor: c.solid, color: c.solidText, borderColor: c.solid } : undefined}
                  title={`${app.name} — ${t(meta.titleKey)}`}
                >
                  <WorkTypeIcon size={12} className="shrink-0" aria-hidden />
                  {app.logo_url && (
                    <img src={app.logo_url} className="w-3.5 h-3.5 rounded-full object-cover shrink-0" alt="" width={14} height={14} />
                  )}
                  <span className="truncate">{app.name}</span>
                  <span className="shrink-0 tabular-nums">({count.toLocaleString('en-US')})</span>
                </Button>
              );
            })}
            {overflowPlatformApps.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-8 gap-1 rounded-full px-2.5 text-xs border-border/80 shadow-2xs">
                    <MoreHorizontal size={14} aria-hidden /> {t('ordersMoreWithCount', { count: overflowPlatformApps.length })}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-52">
                  {overflowPlatformApps.map((app) => (
                    <DropdownMenuItem key={app.id} onClick={() => onPlatformFilter(app.id)} className="gap-2">
                      {platformFilter === app.id ? <Check size={14} aria-hidden /> : <span className="w-3.5" aria-hidden />}
                      <span className="flex-1 truncate">{app.name}</span>
                      <span className="tabular-nums text-muted-foreground">{(platformOrderTotals[app.id] ?? 0).toLocaleString('en-US')}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </>
      )}

      {placedToolbarActions}
    </TableToolbar>
  );
}

export function OrdersSpreadsheetHint(props: Readonly<{ isMonthLocked: boolean }>) {
  const { isMonthLocked } = props;
  const { t } = useTranslation();
  return (
    <p className="flex flex-shrink-0 items-center gap-1.5 text-xs leading-normal text-muted-foreground px-1 py-0.5">
      {isMonthLocked ? (
        <LockKeyhole size={13} className="text-warning shrink-0" aria-hidden />
      ) : (
        <Lightbulb size={13} className="text-warning shrink-0" aria-hidden />
      )}
      <span>{isMonthLocked ? t('ordersMonthLockedHint') : t('ordersGridHint')}</span>
    </p>
  );
}
