import { useTranslation } from 'react-i18next';
import { Input } from '@shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { ALL_STATUSES } from '@modules/vehicles/types';
import { ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import { type VehicleColumnFilters } from '@modules/vehicles/lib/vehicleFilters';
import { DateRangeField } from '@shared/components/DateRangeField';
import { vehicleStatusLabel } from '@modules/vehicles/lib/motorcycleDisplay';

export const VEHICLE_DATE_FILTER_KEYS = new Set<keyof VehicleColumnFilters>([
  'insuranceExpiry',
  'registrationExpiry',
  'authorizationExpiry',
]);

export const VEHICLE_SELECT_FILTER_OPTIONS: Partial<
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

export function VehicleDateColumnFilter({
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

export function VehicleColumnFilterControl({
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
