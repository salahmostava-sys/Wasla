import { normalizePlate } from '@core/fuelImportCore.js';

/**
 * Matching an official report's plate against a rented vehicle.
 *
 * The traffic report writes plates digits-first ("9771 ب أ") while the fleet stores
 * them letters-first, and neither side is consistent about spacing — so a plain
 * string compare misses almost every rental bike. Each plate is reduced to a
 * spaceless key plus a reversed-word-order key, and a hit on either counts.
 *
 * Shared by the review queue and the staged table so a violation cannot be flagged
 * as a rental in one screen and not the other.
 */

export type RentalVehiclePlate = {
  plate_number: string | null;
  plate_number_en: string | null;
  rental_lessor_name: string | null;
  rental_start_date: string;
  rental_end_date: string | null;
};

/** Empty when the plate carries nothing recognisable, so it can never match. */
export const rentalPlateKeys = (plate: string | null | undefined): string[] => {
  const normalized = normalizePlate(plate);
  if (!normalized) return [];
  return [normalized.replace(/\s+/gu, ''), normalized.split(' ').reverse().join('')];
};

/** Every key a rented vehicle can be recognised by, mapped to its lessor's name. */
export const buildRentalPlateLookup = (vehicles: RentalVehiclePlate[]): Map<string, RentalVehiclePlate[]> => {
  const lookup = new Map<string, RentalVehiclePlate[]>();
  vehicles.forEach((vehicle) => [vehicle.plate_number, vehicle.plate_number_en].forEach((plate) => {
    rentalPlateKeys(plate).forEach((key) => lookup.set(key, [...(lookup.get(key) ?? []), vehicle]));
  }));
  return lookup;
};

export type RentalMatch = {
  isRental: boolean;
  /** Empty string when the vehicle is rented but no lessor was recorded against it. */
  lessorName: string;
};

/**
 * Looks one plate up. `isRental` is driven by the lookup containing the key at all —
 * a rented vehicle with no lessor recorded is still rented, and saying so is what
 * lets the operator go and fill the missing name in.
 */
export function matchRentalPlate(
  plate: string | null | undefined,
  incidentDate: string,
  lookup: Map<string, RentalVehiclePlate[]>,
): RentalMatch {
  for (const key of rentalPlateKeys(plate)) {
    const rental = lookup.get(key)?.find((item) => item.rental_start_date <= incidentDate
      && (!item.rental_end_date || item.rental_end_date >= incidentDate));
    if (rental) return { isRental: true, lessorName: rental.rental_lessor_name ?? '' };
  }
  return { isRental: false, lessorName: '' };
}
