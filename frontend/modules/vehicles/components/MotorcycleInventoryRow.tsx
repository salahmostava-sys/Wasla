import type { VehicleInventoryRow } from '@services/vehicleReportService';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import { Edit, Trash2, Bike, FileText, Car, Loader2, CircleCheck, Wrench, TriangleAlert, BadgeDollarSign, PauseCircle, CircleStop, Calendar, Wallet, MoreVertical, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@shared/components/ui/select';
import { Switch } from '@shared/components/ui/switch';
import { format } from 'date-fns';
import { usePermissions } from '@shared/hooks/usePermissions';
import { ALL_STATUSES, type VehicleStatus } from '@modules/vehicles/types';
import { getNextMonthlyRentalDueDate } from '@shared/lib/vehicleRental';
import { useMotorcycleInventoryController } from '@modules/vehicles/hooks/useMotorcycleInventoryController';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
import { vehicleStatusLabel, displayCell } from '@modules/vehicles/lib/motorcycleDisplay';

const VEHICLE_STATUS_BADGE_CLASSES: Record<VehicleStatus, string> = {
  active:
    'border-success/30 bg-success/10 text-success ',
  maintenance:
    'border-warning/30 bg-warning/10 text-foreground ',
  breakdown:
    'border-destructive/30 bg-destructive/10 text-destructive ',
  rental:
    'border-info/30 bg-info/10 text-info ',
  inactive: 'border-border bg-muted text-foreground ',
  ended: 'border-border bg-muted text-foreground ',
};

const VEHICLE_STATUS_ICONS: Record<VehicleStatus, LucideIcon> = {
  active: CircleCheck,
  maintenance: Wrench,
  breakdown: TriangleAlert,
  rental: BadgeDollarSign,
  inactive: PauseCircle,
  ended: CircleStop,
};

const formatDateCell = (date: string | null | undefined) => {
  if (!date) return '—';
  return format(new Date(date), 'yyyy-MM-dd');
};

const formatNextRentalDueDate = (rentalStartDate: string | null | undefined) => {
  if (!rentalStartDate) return null;
  const dueDate = getNextMonthlyRentalDueDate(rentalStartDate);
  return dueDate ? format(dueDate, 'yyyy-MM-dd') : null;
};

export type MotorcycleInventoryRowProps = Readonly<{
  v: VehicleInventoryRow;
  permissions: ReturnType<typeof usePermissions>['permissions'];
  updatingVehicleId: string | null;
  handleQuickVehicleUpdate: ReturnType<typeof useMotorcycleInventoryController>['updateVehicle'];
  openEditForm: ReturnType<typeof useMotorcycleInventoryController>['openEditForm'];
  setDetailsVehicle: ReturnType<typeof useMotorcycleInventoryController>['setDetailsVehicle'];
  setDeleteVehicle: ReturnType<typeof useMotorcycleInventoryController>['setDeleteVehicle'];
}>;

// Memoized: the page re-renders on every search keystroke, and a row's props
// only change when its own vehicle (or the shared quick-edit lock) does.
export const MotorcycleInventoryRow = memo(function MotorcycleInventoryRow({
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
      <td className="ta-td font-mono text-xs">
        <span dir="ltr">{displayCell(v.serial_number)}</span>
      </td>
      <td className="ta-td font-mono text-xs">
        <span dir="ltr">{displayCell(v.chassis_number)}</span>
      </td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.insurance_expiry)}</td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.registration_expiry)}</td>
      <td className="ta-td whitespace-nowrap">{formatDateCell(v.authorization_expiry)}</td>
      <td className="ta-td font-bold text-destructive ">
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
});

function MotorcycleIdentityCell({ v }: Pick<MotorcycleInventoryRowProps, 'v'>) {
  return (
    <td className="ta-td">
      <div className="flex items-center justify-center gap-2">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            v.type === 'motorcycle'
              ? 'bg-info/10 text-info '
              : 'bg-primary/10 text-primary '
          }`}
        >
          {v.type === 'motorcycle' ? <Bike size={18} /> : <Car size={18} />}
        </div>
        <div>
          <p className="font-bold text-foreground">{v.plate_number}</p>
          <p className="text-xs text-muted-foreground" dir="ltr">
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
          color="success"
          // Dense inventory row: shrinks the adapter's 44×24 default track to
          // 32×18 so the control doesn't dominate a row of 12-14px text.
          // Geometry stays self-consistent with the default's own recipe (4px
          // inline padding, thumb flush against the far edge when selected) —
          // see shared/components/ui/switch.tsx. The thumb travels by transform
          // (track 32 - padding 8 - thumb 12 = 12px = 0.75rem), so this override
          // replaces the default's translate, not a margin.
          classNames={{
            track: 'w-8 h-[18px]',
            thumb: 'w-3 h-3 group-selected:translate-x-[calc(var(--dir-sign)*0.75rem)]',
          }}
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
        <span className="font-semibold text-info ">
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
          className={`relative mx-auto h-10 w-32 min-w-32 justify-center rounded-lg px-8 text-center text-xs font-bold shadow-none disabled:opacity-100 [&>svg]:absolute [&>svg]:start-2 [&>svg]:h-3 [&>svg]:w-3 ${VEHICLE_STATUS_BADGE_CLASSES[v.status]}`}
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
            <p className="flex items-center gap-1 text-info font-medium">
              <Calendar size={11} aria-hidden /> {formatDateCell(v.rental_start_date)}
            </p>
          )}
          {v.rental_monthly_amount != null && (
            <p className="flex items-center gap-1 text-info ">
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

function hasRentalDetails(vehicle: VehicleInventoryRow): boolean {
  return Boolean(
    vehicle.status === 'rental' && (vehicle.rental_start_date || vehicle.rental_monthly_amount),
  );
}
