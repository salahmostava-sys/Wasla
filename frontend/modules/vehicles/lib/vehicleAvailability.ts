type VehicleAvailabilityRow = {
  id: string;
  status: string;
};

type VehicleCustodyRow = {
  vehicle_id: string;
  end_date?: string | null;
  returned_at?: string | null;
};

const hasActiveCustody = (custody: VehicleCustodyRow) =>
  !custody.end_date && !custody.returned_at;

export function getAvailableVehicles<T extends VehicleAvailabilityRow>(
  vehicles: readonly T[],
  riderAssignments: readonly VehicleCustodyRow[],
  rentalAssignments: readonly VehicleCustodyRow[],
): T[] {
  const unavailableVehicleIds = new Set(
    [...riderAssignments, ...rentalAssignments]
      .filter(hasActiveCustody)
      .map((custody) => custody.vehicle_id),
  );

  return vehicles.filter(
    (vehicle) => vehicle.status === 'active' && !unavailableVehicleIds.has(vehicle.id),
  );
}
