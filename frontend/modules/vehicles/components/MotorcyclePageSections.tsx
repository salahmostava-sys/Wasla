import { CircleCheck, Plus, Search, TriangleAlert, X } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import {
  TableToolbar,
  TableToolbarGroup,
  TableToolbarPrimary,
  TableToolbarSummary,
} from '@shared/components/table/TableToolbar';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { ALL_STATUSES } from '@modules/vehicles/types';
import type { MotorcycleFileHint } from '@modules/vehicles/hooks/useMotorcycleFileActions';

interface MotorcyclePageHeaderProps {
  canEdit: boolean;
  onExport: () => void;
  onDownloadTemplate: () => void;
  onImportFile: (file: File) => void;
  onPrint: () => void;
  onAdd: () => void;
  onWarmForm: () => void;
}

export function MotorcyclePageHeader({
  canEdit,
  onExport,
  onDownloadTemplate,
  onImportFile,
  onPrint,
  onAdd,
  onWarmForm,
}: Readonly<MotorcyclePageHeaderProps>) {
  const { t } = useTranslation();
  const actions = (
    <>
      <FileActionsMenu
        onExport={onExport}
        onDownloadTemplate={onDownloadTemplate}
        onImportFile={canEdit ? onImportFile : undefined}
        onPrint={onPrint}
        hideImport={!canEdit}
      />
      {canEdit && (
        <Button className="gap-2" onClick={onAdd} onMouseEnter={onWarmForm} onFocus={onWarmForm}>
          <Plus size={16} aria-hidden="true" /> {t('pageUiAddVehicle')}
        </Button>
      )}
    </>
  );
  return (
    <PageHeader
      title={t('pageUiVehicleInventory')}
      breadcrumbs={[t('pageUiOperations'), t('pageUiVehicleInventory')]}
      breadcrumbLabel={t('pageUiVehicleBreadcrumb')}
      description={t('pageUiVehicleInventoryDescription')}
      actions={actions}
    />
  );
}

interface MotorcycleFiltersToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  type: string;
  onTypeChange: (value: string) => void;
  hasActiveFilters: boolean;
  onReset: () => void;
  visibleCount: number;
  totalCount: number;
}

export function MotorcycleFiltersToolbar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  type,
  onTypeChange,
  hasActiveFilters,
  onReset,
  visibleCount,
  totalCount,
}: Readonly<MotorcycleFiltersToolbarProps>) {
  function renderVehicleTypeSelector() {
    return (
      <Select value={type} onValueChange={onTypeChange}>
        <SelectTrigger aria-label={t('pageUiFilterVehicleType')} className="h-9 w-full sm:w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('pageUiAllTypes')}</SelectItem>
          <SelectItem value="motorcycle">{t('pageUiMotorcycle')}</SelectItem>
          <SelectItem value="car">{t('pageUiCar')}</SelectItem>
        </SelectContent>
      </Select>
    );
  }

  const { t } = useTranslation();

  return (
    <TableToolbar ariaLabel={t('pageUiVehicleToolbar')}>
      <TableToolbarPrimary className="relative w-full sm:w-72 md:w-80">
        <Search
          size={15}
          className="pointer-events-none absolute inset-inline-start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          aria-label={t('pageUiSearchVehicles')}
          placeholder={t('pageUiInventorySearch')}
          className="h-9 w-full ps-9"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </TableToolbarPrimary>
      <TableToolbarGroup>
        <MotorcycleStatusFilter status={status} onStatusChange={onStatusChange} />
        {renderVehicleTypeSelector()}
        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 gap-1.5 whitespace-nowrap"
            onClick={onReset}
          >
            <X size={14} aria-hidden="true" /> {t('pageUiClearFilters')}
          </Button>
        )}
      </TableToolbarGroup>
      <TableToolbarSummary>
        <Trans
          i18nKey="pageUiVehicleCount"
          values={{
            visible: visibleCount.toLocaleString('en-US'),
            total: totalCount.toLocaleString('en-US'),
          }}
          components={{
            visible: <span className="font-mono tabular-nums" />,
            total: <span className="font-mono tabular-nums" />,
          }}
        />
      </TableToolbarSummary>
    </TableToolbar>
  );
}

export function MotorcycleFileFeedback({ hint }: Readonly<{ hint: MotorcycleFileHint | null }>) {
  if (!hint) return null;
  const Icon = hint.kind === 'err' ? TriangleAlert : CircleCheck;
  return (
    <output
      className={`flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm ${
        hint.kind === 'err'
          ? 'border-destructive/40 bg-destructive/10 text-destructive'
          : 'border-success/40 bg-success/10 text-success'
      }`}
      role={hint.kind === 'err' ? 'alert' : 'status'}
    >
      <Icon size={14} aria-hidden="true" />
      {hint.message}
    </output>
  );
}

export function VehicleQueryLimitNotice({
  count,
  limit,
}: Readonly<{ count: number; limit: number }>) {
  const { t } = useTranslation();
  if (count < limit) return null;
  return (
    <p
      className="rounded-lg border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-foreground"
      role="status"
    >
      {t('pageUiVehicleLimit', { limit: limit.toLocaleString('en-US') })}
    </p>
  );
}

function MotorcycleStatusFilter({
  status,
  onStatusChange,
}: Readonly<Pick<MotorcycleFiltersToolbarProps, 'status' | 'onStatusChange'>>) {
  const { t } = useTranslation();
  const statusKeys = {
    active: 'pageUiAvailable',
    maintenance: 'pageUiMaintenance',
    breakdown: 'pageUiOutOfService',
    rental: 'pageUiRental',
    ended: 'pageUiScrapped',
    inactive: 'pageUiInactive',
  };
  return (
    <Select value={status} onValueChange={onStatusChange}>
      <SelectTrigger aria-label={t('pageUiFilterVehicleStatus')} className="h-9 w-full sm:w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('pageUiAllStatuses')}</SelectItem>
        {ALL_STATUSES.map((value) => (
          <SelectItem key={value} value={value}>
            {t(statusKeys[value])}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
