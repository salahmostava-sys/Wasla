import { describe, expect, it } from 'vitest';
import {
  isMileageWithinVehicleAssignment,
  selectCurrentRider,
} from './vehicleReportService';

describe('vehicle report assignment boundaries', () => {
  it('counts mileage only during the vehicle assignment', () => {
    expect(isMileageWithinVehicleAssignment('2026-08-05', '2026-08-01', '2026-08-10')).toBe(true);
    expect(isMileageWithinVehicleAssignment('2026-07-31', '2026-08-01', '2026-08-10')).toBe(false);
    expect(isMileageWithinVehicleAssignment('2026-08-11', '2026-08-01', '2026-08-10')).toBe(false);
  });

  it('does not show a future assignment as the current rider', () => {
    expect(selectCurrentRider([
      { vehicle_id: 'v1', start_date: '2026-08-20', employees: { name: 'مستقبلي' } },
      { vehicle_id: 'v1', start_date: '2026-08-01', employees: { name: 'حالي' } },
    ], '2026-08-11')).toEqual({ v1: 'حالي' });
  });
});
