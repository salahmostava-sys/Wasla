import type { VehicleReportRow } from '@services/vehicleReportService';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';

import type React from 'react';
import { Suspense, lazy, useEffect } from 'react';
import {
  Edit,
  Trash2,
  Bike,
  FileText,
  Car,
  Loader2,
  CircleCheck,
  Wrench,
  TriangleAlert,
  BadgeDollarSign,
  PauseCircle,
  CircleStop,
  Calendar,
  Wallet,
  Fuel,
  MoreVertical,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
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
import { Switch } from '@shared/components/ui/switch';
import { VEHICLES_QUERY_MAX_ROWS } from '@services/vehicleService';
import { useToast } from '@shared/hooks/use-toast';
import { format } from 'date-fns';
import { usePermissions } from '@shared/hooks/usePermissions';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useMotorcyclesData } from '@shared/hooks/useMotorcyclesData';
import { ALL_STATUSES, type VehicleStatus } from '@modules/vehicles/types';
import { getNextMonthlyRentalDueDate } from '@shared/lib/vehicleRental';
import {
  ColumnFilterPopover,
  ColumnTextFilter,
} from '@shared/components/table/ColumnFilterPopover';
import {
  isActiveVehicleColumnFilter,
  type VehicleColumnFilters,
} from '@modules/vehicles/lib/vehicleFilters';
import { useMotorcycleTableView } from '@modules/vehicles/hooks/useMotorcycleTableView';
import { useMotorcycleInventoryController } from '@modules/vehicles/hooks/useMotorcycleInventoryController';
import { useMotorcycleFileActions } from '@modules/vehicles/hooks/useMotorcycleFileActions';
import { MotorcycleInventorySummary } from '@modules/vehicles/components/MotorcycleInventorySummary';
import {
  MotorcycleFileFeedback,
  MotorcycleFiltersToolbar,
  MotorcyclePageHeader,
  VehicleQueryLimitNotice,
} from '@modules/vehicles/components/MotorcyclePageSections';
import { DateRangeField } from '@shared/components/DateRangeField';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';

const loadVehicleFormModal = () => import('@modules/vehicles/components/VehicleFormModal');

const LazyVehicleFormModal = lazy(() =>
  loadVehicleFormModal().then((module) => ({ default: module.VehicleFormModal })),
);

const prefetchVehicleFormModal = () => {
  loadVehicleFormModal();
};

const loadVehicleDetailsModal = () => import('@modules/vehicles/components/VehicleDetailsModal');

const LazyVehicleDetailsModal = lazy(() =>
  loadVehicleDetailsModal().then((module) => ({ default: module.VehicleDetailsModal })),
);

const VEHICLE_STATUS_BADGE_CLASSES: Record<VehicleStatus, string> = {
  active:
    'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
  maintenance:
    'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
  breakdown:
    'border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200',
  rental:
    'border-blue-200 bg-blue-100 text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200',
  inactive: 'border-slate-300 bg-slate-100 text-foreground dark:border-slate-700 dark:bg-slate-800',
  ended: 'border-zinc-300 bg-zinc-200 text-foreground dark:border-zinc-700 dark:bg-zinc-800',
};

const vehicleStatusLabel = (status: VehicleStatus) =>
  ({
    active: 'pageUiAvailable',
    breakdown: 'pageUiOutOfService',
    maintenance: 'pageUiMaintenance',
    ended: 'pageUiScrapped',
    rental: 'pageUiRental',
    inactive: 'pageUiInactive',
  })[status];

const VEHICLE_STATUS_ICONS: Record<VehicleStatus, LucideIcon> = {
  active: CircleCheck,
  maintenance: Wrench,
  breakdown: TriangleAlert,
  rental: BadgeDollarSign,
  inactive: PauseCircle,
  ended: CircleStop,
};

const VEHICLE_TABLE_COLUMNS: Array<{
  key: keyof VehicleColumnFilters;
  label: string;
  className?: string;
}> = [
  { key: 'plate', label: 'pageUiPlateNumber' },
  { key: 'chip', label: 'pageUiFuelChipStatus', className: 'w-32' },
  { key: 'rider', label: 'pageUiRider' },
  { key: 'status', label: 'pageUiMotorcycleStatus', className: 'w-36' },
  { key: 'brandModel', label: 'pageUiBrandModel' },
  { key: 'year', label: 'pageUiYear' },
  { key: 'serialNumber', label: 'pageUiSerialNumber' },
  { key: 'chassisNumber', label: 'pageUiChassisNumber' },
  { key: 'insuranceExpiry', label: 'pageUiInsuranceColumn' },
  { key: 'registrationExpiry', label: 'pageUiRegistrationColumn' },
  { key: 'authorizationExpiry', label: 'pageUiAuthorizationColumn' },
  { key: 'minimumMaintenanceCost', label: 'pageUiMaintenanceCost' },
  { key: 'rental', label: 'pageUiRentalColumn' },
];

const VEHICLE_DATE_FILTER_KEYS = new Set<keyof VehicleColumnFilters>([
  'insuranceExpiry',
  'registrationExpiry',
  'authorizationExpiry',
]);

const VEHICLE_SELECT_FILTER_OPTIONS: Partial<
  Record<keyof VehicleColumnFilters, Array<{ value: string; label: string }>>
> = {
  chip: [
    { value: 'all', label: 'pageUiAll' },
    { value: 'present', label: 'pageUiPresent' },
    { value: 'absent', label: 'pageUiAbsent' },
  ],
  status: [
    { value: 'all', label: 'pageUiAll' },
    ...ALL_STATUSES.map((status) => ({ value: status, label: vehicleStatusLabel(status) })),
  ],
  rental: [
    { value: 'all', label: 'pageUiAll' },
    { value: 'with_rental', label: 'pageUiRental' },
    { value: 'without_rental', label: 'pageUiWithoutRental' },
  ],
};

function VehicleDateColumnFilter({
  value,
  onChange,
}: Readonly<{ value: string; onChange: (value: string) => void }>) {
  const { t: tr } = useTranslation();
  const [from = '', to = ''] = value.includes('..') ? value.split('..') : [value, ''];
  const updateRange = (nextFrom: string, nextTo: string) => {
    if (!nextFrom && !nextTo) onChange('');
    else if (nextTo) onChange(`${nextFrom}..${nextTo}`);
    else onChange(nextFrom);
  };

  return (
    <fieldset className="space-y-1.5" aria-label={tr('pageUiDateRange')}>
      <DateRangeField from={from} to={to} onChange={(next) => updateRange(next.from, next.to)} />
    </fieldset>
  );
}

function VehicleColumnFilterControl({
  filterKey,
  filters,
  onChange,
}: Readonly<{
  filterKey: keyof VehicleColumnFilters;
  filters: VehicleColumnFilters;
  onChange: (key: keyof VehicleColumnFilters, value: string) => void;
}>) {
  const { t: tr } = useTranslation();
  const value = filters[filterKey];
  const selectOptions = VEHICLE_SELECT_FILTER_OPTIONS[filterKey];
  if (selectOptions) {
    return (
      <Select value={value} onValueChange={(nextValue) => onChange(filterKey, nextValue)}>
        <SelectTrigger className="h-7 w-full text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {selectOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {tr(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (VEHICLE_DATE_FILTER_KEYS.has(filterKey)) {
    return (
      <VehicleDateColumnFilter
        value={value}
        onChange={(nextValue) => onChange(filterKey, nextValue)}
      />
    );
  }
  if (filterKey === 'minimumMaintenanceCost') {
    return (
      <Input
        type="number"
        min="0"
        value={value}
        onChange={(event) => onChange(filterKey, event.target.value)}
        placeholder={tr('pageUiMinimum')}
        className="h-7 text-xs"
        dir="ltr"
      />
    );
  }
  return (
    <ColumnTextFilter value={value} onChange={(nextValue) => onChange(filterKey, nextValue)} />
  );
}

const displayCell = (value: string | number | null | undefined) => value || '—';

const formatDateCell = (date: string | null | undefined) => {
  if (!date) return '—';
  return format(new Date(date), 'yyyy/MM/dd');
};

const formatNextRentalDueDate = (rentalStartDate: string | null | undefined) => {
  if (!rentalStartDate) return null;
  const dueDate = getNextMonthlyRentalDueDate(rentalStartDate);
  return dueDate ? format(dueDate, 'yyyy/MM/dd') : null;
};

// ─── Main Component ───────────────────────────────────────────────────────────
const Motorcycles = () => {
  const { t: tr, i18n } = useTranslation();
  const { toast } = useToast();
  const { permissions } = usePermissions('vehicles');
  const {
    data: vehiclesData = [],
    isLoading: loading,
    error: vehiclesError,
    refetch: refetchVehicles,
  } = useMotorcyclesData();
  const inventory = useMotorcycleInventoryController({
    vehicles: vehiclesData,
    canEdit: permissions.can_edit,
    refetch: refetchVehicles,
    prefetchForm: prefetchVehicleFormModal,
  });
  const {
    rows: data,
    showForm,
    editVehicle,
    closeForm,
    openCreateForm,
    openEditForm,
    deleteVehicle,
    setDeleteVehicle,
    deletingVehicle,
    confirmDeleteVehicle,
    detailsVehicle,
    setDetailsVehicle,
    updatingVehicleId,
    updateVehicle: handleQuickVehicleUpdate,
  } = inventory;
  const {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    columnFilters,
    updateColumnFilter,
    filteredRows: filtered,
    stats,
    hasActiveFilters,
    resetFilters: resetTableFilters,
  } = useMotorcycleTableView(data);

  useEffect(() => {
    if (!vehiclesError) return;
    const message =
      vehiclesError instanceof Error ? vehiclesError.message : tr('pageUiVehicleUnexpectedError');
    toast({ title: tr('pageUiLoadError'), description: message, variant: 'destructive' });
  }, [vehiclesError, toast, tr]);

  const {
    hint: fileIoHint,
    tableRef,
    downloadTemplate: handleTemplate,
    exportExcel: handleExport,
    importFile: importMotorcycleFile,
    printTable: handlePrint,
  } = useMotorcycleFileActions({
    rows: filtered,
    refetch: refetchVehicles,
  });

  function renderVehicleDeletion() {
    return (
      <AlertDialogContent dir={i18n.dir()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{tr('pageUiConfirmDelete')}</AlertDialogTitle>
          <AlertDialogDescription>
            {tr('pageUiDeleteVehicleQuestion', { plate: deleteVehicle?.plate_number })}{' '}
            {tr('pageUiIrreversible')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tr('pageUiCancel')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirmDeleteVehicle}
            disabled={deletingVehicle}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deletingVehicle ? tr('pageUiDeletingVehicle') : tr('pageUiDelete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    );
  }

  return (
    <div className="ds-page vehicles-page space-y-4" dir={i18n.dir()}>
      <MotorcyclePageHeader
        canEdit={permissions.can_edit}
        onExport={handleExport}
        onDownloadTemplate={handleTemplate}
        onImportFile={importMotorcycleFile}
        onPrint={handlePrint}
        onAdd={openCreateForm}
        onWarmForm={prefetchVehicleFormModal}
      />

      <MotorcycleInventorySummary summary={stats} />

      <MotorcycleFiltersToolbar
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        type={typeFilter}
        onTypeChange={setTypeFilter}
        hasActiveFilters={hasActiveFilters}
        onReset={resetTableFilters}
        visibleCount={filtered.length}
        totalCount={data.length}
      />
      <MotorcycleFileFeedback hint={fileIoHint} />
      <VehicleQueryLimitNotice count={data.length} limit={VEHICLES_QUERY_MAX_ROWS} />

      {/* Table & Row-based View */}
      <div className="ta-table-wrap">
        <MotorcycleInventoryContent
          loading={loading}
          filtered={filtered}
          hasActiveFilters={hasActiveFilters}
          resetTableFilters={resetTableFilters}
          columnFilters={columnFilters}
          updateColumnFilter={updateColumnFilter}
          permissions={permissions}
          updatingVehicleId={updatingVehicleId}
          handleQuickVehicleUpdate={handleQuickVehicleUpdate}
          openEditForm={openEditForm}
          setDetailsVehicle={setDetailsVehicle}
          setDeleteVehicle={setDeleteVehicle}
        />

        {/* Hidden Table for Printing */}
        <MotorcyclePrintTable filtered={filtered} tableRef={tableRef} />
      </div>

      {showForm && (
        <Suspense fallback={null}>
          <LazyVehicleFormModal
            open={showForm}
            onClose={closeForm}
            onSaved={() => refetchVehicles().catch(() => {})}
            editVehicle={editVehicle}
          />
        </Suspense>
      )}

      {detailsVehicle && (
        <Suspense fallback={null}>
          <LazyVehicleDetailsModal
            vehicle={detailsVehicle}
            canEdit={permissions.can_edit}
            canDelete={permissions.can_delete}
            onClose={() => setDetailsVehicle(null)}
          />
        </Suspense>
      )}

      <AlertDialog
        open={Boolean(deleteVehicle)}
        onOpenChange={(open) => {
          if (!open) setDeleteVehicle(null);
        }}
      >
        {renderVehicleDeletion()}
      </AlertDialog>
    </div>
  );
};

export default Motorcycles;

type MotorcycleInventoryRowProps = Readonly<{
  v: VehicleReportRow;
  permissions: ReturnType<typeof usePermissions>['permissions'];
  updatingVehicleId: string | null;
  handleQuickVehicleUpdate: ReturnType<typeof useMotorcycleInventoryController>['updateVehicle'];
  openEditForm: ReturnType<typeof useMotorcycleInventoryController>['openEditForm'];
  setDetailsVehicle: ReturnType<typeof useMotorcycleInventoryController>['setDetailsVehicle'];
  setDeleteVehicle: ReturnType<typeof useMotorcycleInventoryController>['setDeleteVehicle'];
}>;

function MotorcycleInventoryRow({
  v,
  permissions,
  updatingVehicleId,
  handleQuickVehicleUpdate,
  openEditForm,
  setDetailsVehicle,
  setDeleteVehicle,
}: MotorcycleInventoryRowProps) {
  const { t: tr } = useTranslation();
  const totalCost = v.total_maintenance_cost ?? 0;
  return (
    <tr className="h-12 border-b border-border/40 transition-colors last:border-b-0 hover:bg-muted/30">
      <MotorcycleIdentityCell v={v} />
      <MotorcycleFuelChipCell
        v={v}
        permissions={permissions}
        updatingVehicleId={updatingVehicleId}
        handleQuickVehicleUpdate={handleQuickVehicleUpdate}
      />
      <MotorcycleRiderCell v={v} />
      <MotorcycleStatusCell
        v={v}
        permissions={permissions}
        updatingVehicleId={updatingVehicleId}
        handleQuickVehicleUpdate={handleQuickVehicleUpdate}
        openEditForm={openEditForm}
      />
      <td className="ta-td font-medium">{[v.brand, v.model].filter(Boolean).join(' / ') || '—'}</td>
      <td className="ta-td">{displayCell(v.year)}</td>
      <td className="ta-td font-mono text-xs" dir="ltr">
        {displayCell(v.serial_number)}
      </td>
      <td className="ta-td font-mono text-xs" dir="ltr">
        {displayCell(v.chassis_number)}
      </td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.insurance_expiry)}</td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.registration_expiry)}</td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.authorization_expiry)}</td>
      <td className="ta-td font-bold text-rose-600 dark:text-rose-400">
        {formatCurrency(totalCost, tr('pageUiSar'))}
      </td>
      <MotorcycleRentalCell v={v} />
      <MotorcycleActionsCell
        v={v}
        permissions={permissions}
        setDetailsVehicle={setDetailsVehicle}
        openEditForm={openEditForm}
        setDeleteVehicle={setDeleteVehicle}
      />
    </tr>
  );
}
function MotorcycleIdentityCell({ v }: Pick<MotorcycleInventoryRowProps, 'v'>) {
  return (
    <td className="ta-td">
      <div className="flex items-center justify-center gap-2">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            v.type === 'motorcycle'
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
              : 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400'
          }`}
        >
          {v.type === 'motorcycle' ? <Bike size={18} /> : <Car size={18} />}
        </div>
        <div>
          <p className="font-bold text-foreground">{v.plate_number}</p>
          <p className="text-[11px] text-muted-foreground" dir="ltr">
            {displayCell(v.plate_number_en)}
          </p>
        </div>
      </div>
    </td>
  );
}

function MotorcycleFuelChipCell({
  v,
  permissions,
  updatingVehicleId,
  handleQuickVehicleUpdate,
}: Pick<
  MotorcycleInventoryRowProps,
  'v' | 'permissions' | 'updatingVehicleId' | 'handleQuickVehicleUpdate'
>) {
  const { t: tr } = useTranslation();

  return (
    <td className="ta-td text-center">
      <div className="flex items-center justify-center gap-1.5">
        <Switch
          checked={v.has_fuel_chip}
          onCheckedChange={(hasFuelChip) => {
            handleQuickVehicleUpdate(
              v,
              { has_fuel_chip: hasFuelChip },
              hasFuelChip ? tr('pageUiChipPresentSaved') : tr('pageUiChipAbsentSaved'),
            );
          }}
          disabled={!permissions.can_edit || updatingVehicleId !== null}
          aria-label={tr('pageUiChangeChip', { plate: v.plate_number })}
          size="sm"
          color="success"
        />
        {updatingVehicleId === v.id && (
          <Loader2 size={13} className="animate-spin text-primary ms-1" />
        )}
      </div>
    </td>
  );
}

function MotorcycleRiderCell({ v }: Pick<MotorcycleInventoryRowProps, 'v'>) {
  const { t: tr } = useTranslation();

  return (
    <td className="ta-td">
      {v.current_rider ? (
        <Link
          to={`/vehicle-assignment?search=${encodeURIComponent(v.current_rider)}`}
          className="font-semibold text-primary hover:underline"
        >
          {v.current_rider}
        </Link>
      ) : v.status === 'rental' && v.rental_lessor_name ? (
        <span className="font-semibold text-blue-700 dark:text-blue-300">
          {v.rental_lessor_name}
        </span>
      ) : (
        <span className="text-muted-foreground">{tr('pageUiNoRider')}</span>
      )}
    </td>
  );
}

function MotorcycleStatusCell({
  v,
  permissions,
  updatingVehicleId,
  handleQuickVehicleUpdate,
  openEditForm,
}: Pick<
  MotorcycleInventoryRowProps,
  'v' | 'permissions' | 'updatingVehicleId' | 'handleQuickVehicleUpdate' | 'openEditForm'
>) {
  const { t: tr } = useTranslation();
  const StatusIcon = VEHICLE_STATUS_ICONS[v.status];
  return (
    <td className="ta-td text-center">
      <Select
        value={v.status}
        onValueChange={(status) => {
          const nextStatus = status as VehicleStatus;
          if (nextStatus === 'rental') {
            openEditForm({ ...v, status: nextStatus });
            return;
          }
          handleQuickVehicleUpdate(
            v,
            { status: nextStatus },
            tr('pageUiChangedVehicleStatus', { status: tr(vehicleStatusLabel(nextStatus)) }),
          );
        }}
        disabled={!permissions.can_edit || updatingVehicleId !== null}
      >
        <SelectTrigger
          className={`relative mx-auto h-10 w-32 min-w-32 justify-center rounded-lg px-8 text-center text-xs font-bold shadow-none disabled:opacity-100 [&>svg]:absolute [&>svg]:left-2 [&>svg]:h-3 [&>svg]:w-3 ${VEHICLE_STATUS_BADGE_CLASSES[v.status]}`}
          aria-label={tr('pageUiChangeStatus', { plate: v.plate_number })}
        >
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <StatusIcon size={13} aria-hidden="true" />
            {tr(vehicleStatusLabel(v.status))}
          </span>
        </SelectTrigger>
        <SelectContent>
          {ALL_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              {tr(vehicleStatusLabel(status))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </td>
  );
}

function MotorcycleRentalCell({ v }: Pick<MotorcycleInventoryRowProps, 'v'>) {
  const { t: tr } = useTranslation();
  const nextRentalDueDate = formatNextRentalDueDate(v.rental_start_date);
  return (
    <td className="ta-td whitespace-nowrap">
      {hasRentalDetails(v) ? (
        <div className="text-xs">
          {v.rental_start_date && (
            <p className="flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium">
              <Calendar size={11} aria-hidden /> {formatDateCell(v.rental_start_date)}
            </p>
          )}
          {v.rental_monthly_amount != null && (
            <p className="flex items-center gap-1 text-blue-600 dark:text-blue-300">
              <Wallet size={11} aria-hidden />{' '}
              {formatCurrency(v.rental_monthly_amount, tr('pageUiSar'))}
              {tr('pageUiPerMonth')}
            </p>
          )}
          {nextRentalDueDate && (
            <p className="text-muted-foreground">
              {tr('pageUiDueDate')} {nextRentalDueDate}
            </p>
          )}
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </td>
  );
}

function MotorcycleActionsCell({
  v,
  permissions,
  setDetailsVehicle,
  openEditForm,
  setDeleteVehicle,
}: Pick<
  MotorcycleInventoryRowProps,
  'v' | 'permissions' | 'setDetailsVehicle' | 'openEditForm' | 'setDeleteVehicle'
>) {
  const { t: tr } = useTranslation();

  return (
    <td className="ta-td w-14 text-center">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="mx-auto h-8 w-8"
            aria-label={tr('pageUiVehicleActions', { plate: v.plate_number })}
          >
            <MoreVertical size={17} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={() => setDetailsVehicle(v)}>
            <FileText size={15} aria-hidden />
            {tr('pageUiVehicleDocuments')}
          </DropdownMenuItem>
          {permissions.can_edit && (
            <DropdownMenuItem onClick={() => openEditForm(v)}>
              <Edit size={15} aria-hidden />
              {tr('pageUiEditVehicle')}
            </DropdownMenuItem>
          )}
          {permissions.can_delete && (
            <DropdownMenuItem className="text-destructive" onClick={() => setDeleteVehicle(v)}>
              <Trash2 size={15} aria-hidden />
              {tr('pageUiDeleteVehicle')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </td>
  );
}

function MotorcyclePrintRow({ v, idx }: Readonly<{ v: VehicleReportRow; idx: number }>) {
  const { t: tr } = useTranslation();
  return (
    <tr className="border-b border-border/30">
      <td>{idx + 1}</td>
      <td>{v.plate_number}</td>
      <td>{displayCell(v.plate_number_en)}</td>
      <td>{tr(v.type === 'motorcycle' ? 'pageUiMotorcycle' : 'pageUiCar')}</td>
      <td>{displayCell(v.brand)}</td>
      <td>{displayCell(v.model)}</td>
      <td>{v.year ?? '—'}</td>
      <td>{displayCell(v.serial_number)}</td>
      <td>{displayCell(v.chassis_number)}</td>
      <td>{displayCell(v.notes)}</td>
      <td>{displayCell(v.current_rider)}</td>
      <td>{tr(vehicleStatusLabel(v.status))}</td>
      <td>{v.has_fuel_chip ? tr('pageUiYes') : tr('pageUiNo')}</td>
      <td>{displayCell(v.insurance_expiry)}</td>
      <td>{displayCell(v.registration_expiry)}</td>
      <td>{displayCell(v.authorization_expiry)}</td>
      <td>—</td>
    </tr>
  );
}

function MotorcycleInventoryHeader({
  columnFilters,
  updateColumnFilter,
}: Readonly<
  Pick<ReturnType<typeof useMotorcycleTableView>, 'columnFilters' | 'updateColumnFilter'>
>) {
  const { t: tr } = useTranslation();
  return (
    <thead className="bg-muted/70">
      <tr className="border-b border-border/60">
        {VEHICLE_TABLE_COLUMNS.map((column) => {
          const filterValue = columnFilters[column.key];
          return (
            <th key={column.key} className={`ta-th text-center ${column.className ?? ''}`}>
              <div className="flex min-h-11 min-w-max items-center justify-center gap-1 px-2">
                <span className="whitespace-nowrap text-xs">{tr(column.label)}</span>
                <ColumnFilterPopover
                  label={tr(column.label)}
                  active={isActiveVehicleColumnFilter(filterValue)}
                  onClear={() =>
                    updateColumnFilter(
                      column.key,
                      column.key === 'chip' || column.key === 'status' || column.key === 'rental'
                        ? 'all'
                        : '',
                    )
                  }
                >
                  <VehicleColumnFilterControl
                    filterKey={column.key}
                    filters={columnFilters}
                    onChange={updateColumnFilter}
                  />
                </ColumnFilterPopover>
              </div>
            </th>
          );
        })}
        <th className="ta-th w-14 text-center">
          <span className="sr-only">{tr('pageUiActions')}</span>
        </th>
      </tr>
    </thead>
  );
}

function MotorcycleInventoryContent({
  loading,
  filtered,
  hasActiveFilters,
  resetTableFilters,
  columnFilters,
  updateColumnFilter,
  permissions,
  updatingVehicleId,
  handleQuickVehicleUpdate,
  openEditForm,
  setDetailsVehicle,
  setDeleteVehicle,
}: Readonly<
  Omit<MotorcycleInventoryRowProps, 'v'> &
    Pick<
      ReturnType<typeof useMotorcycleTableView>,
      'hasActiveFilters' | 'columnFilters' | 'updateColumnFilter'
    > & { filtered: VehicleReportRow[]; loading: boolean; resetTableFilters: () => void }
>) {
  if (loading) {
    return (
      <div className="space-y-3">
        {['loading-1', 'loading-2', 'loading-3', 'loading-4', 'loading-5'].map((key) => (
          <Skeleton key={key} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  if (filtered.length === 0) {
    return (
      <MotorcycleInventoryEmpty
        hasActiveFilters={hasActiveFilters}
        resetTableFilters={resetTableFilters}
      />
    );
  }
  return (
    <div className="relative overflow-x-auto bg-card">
      <table className="vehicles-table w-full min-w-[1820px] table-fixed text-sm">
        <colgroup>
          {VEHICLE_TABLE_COLUMNS.map((column) => (
            <col key={column.key} />
          ))}
          <col className="w-14" />
        </colgroup>
        <MotorcycleInventoryHeader
          columnFilters={columnFilters}
          updateColumnFilter={updateColumnFilter}
        />
        <tbody>
          {filtered.map((v) => (
            <MotorcycleInventoryRow
              key={v.id}
              v={v}
              permissions={permissions}
              updatingVehicleId={updatingVehicleId}
              handleQuickVehicleUpdate={handleQuickVehicleUpdate}
              openEditForm={openEditForm}
              setDetailsVehicle={setDetailsVehicle}
              setDeleteVehicle={setDeleteVehicle}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MotorcycleInventoryEmpty({
  hasActiveFilters,
  resetTableFilters,
}: Readonly<{ hasActiveFilters: boolean; resetTableFilters: () => void }>) {
  const { t: tr } = useTranslation();
  return (
    <div className="text-center py-16 text-muted-foreground bg-card border border-border/60 rounded-xl">
      <Bike size={40} className="mx-auto mb-3 opacity-30" />
      <p className="font-semibold">
        {hasActiveFilters ? tr('pageUiNoMatching') : tr('pageUiNoVehicles')}
      </p>
      <p className="text-xs">
        {hasActiveFilters ? tr('pageUiChangeVehicleFilters') : tr('pageUiAddVehicleHint')}
      </p>
      {hasActiveFilters && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={resetTableFilters}
        >
          {tr('pageUiClearFilters')}
        </Button>
      )}
    </div>
  );
}

function MotorcyclePrintTable({
  filtered,
  tableRef,
}: Readonly<{
  filtered: VehicleReportRow[];
  tableRef: ReturnType<typeof useMotorcycleFileActions>['tableRef'];
}>) {
  return (
    <div className="hidden">
      <table ref={tableRef} className="w-full min-w-[2200px] table-fixed">
        <colgroup>
          <col style={{ width: 40 }} />
          <col style={{ width: 108 }} />
          <col style={{ width: 108 }} />
          <col style={{ width: 92 }} />
          <col style={{ width: 100 }} />
          <col style={{ width: 100 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 132 }} />
          <col style={{ width: 140 }} />
          <col style={{ width: 300 }} />
          <col style={{ width: 240 }} />
          <col style={{ width: 168 }} />
          <col style={{ width: 104 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 88 }} />
        </colgroup>
        <MotorcyclePrintHeader />
        <tbody>
          {filtered.map((v, idx) => (
            <MotorcyclePrintRow key={v.id} v={v} idx={idx} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MotorcyclePrintHeader() {
  const { t: tr } = useTranslation();
  return (
    <thead className="ta-thead">
      <tr>
        <th className="ta-th">#</th>
        <th className="ta-th">{tr('pageUiPlateArabic')}</th>
        <th className="ta-th">{tr('pageUiPlateEnglish')}</th>
        <th className="ta-th">{tr('pageUiType')}</th>
        <th className="ta-th">{tr('pageUiBrand')}</th>
        <th className="ta-th">{tr('pageUiModel')}</th>
        <th className="ta-th">{tr('pageUiYear')}</th>
        <th className="ta-th">{tr('pageUiSerialNumber')}</th>
        <th className="ta-th">{tr('pageUiChassisNumber')}</th>
        <th className="ta-th min-w-[18rem]">{tr('pageUiNotes')}</th>
        <th className="ta-th min-w-[14rem]">{tr('pageUiCurrentRider')}</th>
        <th className="ta-th">{tr('pageUiStatus')}</th>
        <th className="ta-th">
          <span className="inline-flex items-center gap-1">
            <Fuel size={12} aria-hidden /> {tr('pageUiFuelChip')}
          </span>
        </th>
        <th className="ta-th">{tr('pageUiInsuranceExpiry')}</th>
        <th className="ta-th">{tr('pageUiRegistrationExpiry')}</th>
        <th className="ta-th">{tr('pageUiAuthorizationExpiry')}</th>
        <th className="ta-th">{tr('pageUiActionsPlural')}</th>
      </tr>
    </thead>
  );
}

function hasRentalDetails(vehicle: VehicleReportRow): boolean {
  return Boolean(
    vehicle.status === 'rental' && (vehicle.rental_start_date || vehicle.rental_monthly_amount),
  );
}
