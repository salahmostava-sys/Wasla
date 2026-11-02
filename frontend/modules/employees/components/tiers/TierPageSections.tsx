import { differenceInDays, parseISO } from 'date-fns';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Hash,
  Layers,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { TableActions, type TableActionsProps } from '@shared/components/table/TableActions';
import {
  TableToolbar,
  TableToolbarGroup,
  TableToolbarPrimary,
  TableToolbarSummary,
} from '@shared/components/table/TableToolbar';
import { countUnassignedOrUnusedTierNumbers } from '@modules/employees/lib/tierInventory';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  type AbscondedTierAlert,
  type TierRow,
} from '@modules/employees/types/tier.types';

export function TierEmptyState({
  hasActiveFilters,
  onResetFilters,
}: Readonly<{ hasActiveFilters: boolean; onResetFilters: () => void }>) {
  const { t } = useTranslation();
  if (hasActiveFilters) {
    return (
      <TableStatusPanel
        status="empty"
        title={t('communicationsNoMatches')}
        description={t('communicationsNoMatchesHint')}
        actionLabel={t('communicationsClearFilters')}
        onAction={onResetFilters}
        className="min-h-[min(48vh,26rem)]"
      />
    );
  }

  return (
    <TableStatusPanel
      status="empty"
      title={t('communicationsEmpty')}
      description={t('communicationsEmptyHint')}
      className="min-h-[min(48vh,26rem)]"
    />
  );
}

export function TierPageHeader({
  addingRow,
  canEdit,
  onAdd,
  fileActionsLoading,
  loading,
  onDownloadTemplate,
  onImportFile,
  onExport,
  onPrint,
}: Readonly<{
  addingRow: boolean;
  canEdit: boolean;
  onAdd: () => void;
  fileActionsLoading: boolean;
  loading: boolean;
} & Pick<TableActionsProps, 'onDownloadTemplate' | 'onImportFile' | 'onExport' | 'onPrint'>>) {
  const { t } = useTranslation();
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="page-title flex items-center gap-2"><Layers size={20} aria-hidden /> {t('communications')}</h1>
        <p className="page-subtitle mt-0.5">{t('communicationsSubtitle')}</p>
      </div>
      <div role="group" aria-label={t('communicationsPageActions')} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <TableActions
          onDownloadTemplate={onDownloadTemplate}
          onImportFile={onImportFile}
          onExport={onExport}
          onPrint={onPrint}
          loading={fileActionsLoading}
          disabled={loading}
          hideImport={!canEdit}
          triggerText={t('communicationsFiles')}
          ariaLabel={t('communicationsFileActions')}
          labels={{
            template: t('downloadTemplate'),
            import: t('importExcel'),
            export: t('exportExcel'),
            print: t('print'),
          }}
        />
        <Button className="gap-2" onClick={onAdd} disabled={addingRow || !canEdit}>
          <Plus size={15} aria-hidden /> {t('communicationsAddSim')}
        </Button>
      </div>
    </header>
  );
}

export function TierStats({ tiers, referenceDate = new Date() }: Readonly<{ tiers: TierRow[]; referenceDate?: Date }>) {
  const { t } = useTranslation();
  const stats = [
    { label: t('communicationsTotal'), value: tiers.length, icon: Layers, iconClass: 'text-primary', surface: 'bg-primary/10', valueClass: 'text-foreground' },
    { label: t('communicationsDelivered'), value: tiers.filter((tier) => tier.delivery_status === STATUS_DELIVERED).length, icon: CheckCircle2, iconClass: 'text-success', surface: 'bg-success/10', valueClass: 'text-success' },
    { label: t('communicationsNotDelivered'), value: tiers.filter((tier) => tier.delivery_status === STATUS_NOT_DELIVERED).length, icon: AlertTriangle, iconClass: 'text-muted-foreground', surface: 'bg-muted', valueClass: 'text-muted-foreground' },
    { label: t('communicationsUnassigned'), value: countUnassignedOrUnusedTierNumbers(tiers), icon: AlertTriangle, iconClass: 'text-warning', surface: 'bg-warning/10', valueClass: 'text-warning' },
    {
      label: t('communicationsRenewalSoon'),
      value: tiers.filter((tier) => {
        const days = differenceInDays(parseISO(tier.renewal_date), referenceDate);
        return days >= 0 && days <= 30;
      }).length,
      icon: Calendar,
      iconClass: 'text-warning',
      surface: 'bg-warning/10',
      valueClass: 'text-warning',
    },
  ];

  return (
    <dl className="grid grid-cols-1 gap-1 md:grid-cols-3 md:gap-3 xl:grid-cols-5" aria-label={t('communicationsStatsLabel')}>
      {stats.map(({ label, value, icon: Icon, iconClass, surface, valueClass }) => (
        <div key={label} className="flex items-center justify-between rounded-xl border border-border/50 bg-card p-2 md:p-4">
          <div>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={`mt-0.5 font-mono text-lg font-bold md:text-2xl ${valueClass}`}>{value}</dd>
          </div>
          <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${surface}`} aria-hidden>
            <Icon size={17} className={iconClass} />
          </div>
        </div>
      ))}
    </dl>
  );
}

interface TierToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  loading: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  visibleCount: number;
  totalCount: number;
}

export function TierToolbar(props: Readonly<TierToolbarProps>) {
  const { t } = useTranslation();
  const statusOptions = [
    { value: 'all', label: t('all') },
    { value: STATUS_DELIVERED, label: t('communicationsDelivered') },
    { value: STATUS_NOT_DELIVERED, label: t('communicationsNotDelivered') },
  ];

  return (
    <TableToolbar ariaLabel={t('communicationsToolbar')}>
      <TableToolbarPrimary className="relative isolate w-full sm:w-72 sm:flex-none">
        <Search size={14} className="pointer-events-none absolute start-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label={t('communicationsSearchLabel')}
          placeholder={t('communicationsSearchPlaceholder')}
          className="h-[38px] w-full ps-9 pe-3"
          inputClassName="text-start"
          value={props.search}
          onChange={(event) => props.onSearchChange(event.target.value)}
        />
      </TableToolbarPrimary>
      <TableToolbarGroup className="gap-1">
        {statusOptions.map((status) => (
          <Button
            variant="ghost"
            type="button"
            key={status.value}
            onClick={() => props.onStatusFilterChange(status.value)}
            aria-pressed={props.statusFilter === status.value}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
              props.statusFilter === status.value
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-[var(--ds-field-bg)] border-[var(--ds-field-border)] text-muted-foreground hover:bg-accent'
            }`}
          >
            {status.label}
          </Button>
        ))}
      </TableToolbarGroup>
      {props.hasActiveFilters && (
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={props.onResetFilters}>
          <X size={14} aria-hidden /> {t('communicationsClearFilters')}
        </Button>
      )}
      <TableToolbarSummary>
        {t('communicationsVisibleCount', {
          visible: props.visibleCount.toLocaleString('en-US'),
          total: props.totalCount.toLocaleString('en-US'),
        })}
      </TableToolbarSummary>
    </TableToolbar>
  );
}

export function AbscondedTierBanner({
  count,
  onReview,
  onDismiss,
}: Readonly<{ count: number; onReview: () => void; onDismiss: () => void }>) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3"
    >
      <AlertTriangle size={18} className="shrink-0 text-destructive" aria-hidden />
      <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
        {t('communicationsAbscondedBanner', { count })}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>{t('communicationsLater')}</Button>
        <Button type="button" size="sm" variant="destructive" onClick={onReview}>{t('communicationsReview')}</Button>
      </div>
    </div>
  );
}

export function AbscondedTierReviewDialog({
  open,
  alerts,
  canEdit,
  updating,
  onCancel,
  onConfirm,
}: Readonly<{
  open: boolean;
  alerts: AbscondedTierAlert[];
  canEdit: boolean;
  updating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  const simCount = alerts.reduce((sum, alert) => sum + alert.tierIds.length, 0);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle size={18} aria-hidden /> {t('communicationsAbscondedTitle')}
          </AlertDialogTitle>
          {/* asChild: the body holds a list and paragraphs, which is invalid inside the default <p>. */}
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm leading-relaxed">
              <p>{t('communicationsAbscondedBanner', { count: alerts.length })}</p>
              <ul className="max-h-64 space-y-2 overflow-y-auto">
                {alerts.map((alert) => (
                  <li key={alert.employeeId} className="space-y-1 rounded-lg bg-muted p-3 text-foreground">
                    <p className="font-semibold">{alert.name}</p>
                    <p className="flex items-center gap-1.5"><Hash size={13} aria-hidden /> {t('communicationsSimNumber')}: <span className="font-mono font-semibold">{alert.simNumber}</span></p>
                    <p className="flex items-center gap-1.5"><Car size={13} aria-hidden /> {t('communicationsLastVehicle')}: <span className="font-semibold">{alert.vehiclePlate}</span></p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{t('communicationsAbscondedQuestion')} ({simCount})</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{t('communicationsLater')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={!canEdit || updating}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
          >
            {updating && <Loader2 size={14} className="me-1 animate-spin" aria-hidden />}
            {t('communicationsConfirmChange')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
