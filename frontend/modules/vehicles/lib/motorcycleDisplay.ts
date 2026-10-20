import { type VehicleStatus } from '@modules/vehicles/types';

export const vehicleStatusLabel = (status: VehicleStatus) =>
  ({
    active: 'pageUiAvailable',
    breakdown: 'pageUiOutOfService',
    maintenance: 'pageUiMaintenance',
    ended: 'pageUiScrapped',
    rental: 'pageUiRental',
    inactive: 'pageUiInactive',
  })[status];

export const displayCell = (value: string | number | null | undefined) => value || '—';
