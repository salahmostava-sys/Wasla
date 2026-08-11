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
};

/** Empty when the plate carries nothing recognisable, so it can never match. */
export const rentalPlateKeys = (plate: string | null | undefined): string[] => {
  const normalized = normalizePlate(plate);
  if (!normalized) return [];
  return [normalized.replace(/\s+/gu, ''), normalized.split(' ').reverse().join('')];
};

/** Every key a rented vehicle can be recognised by, mapped to its lessor's name. */
export const buildRentalPlateLookup = (vehicles: RentalVehiclePlate[]): Map<string, string> => new Map(
  vehicles.flatMap((vehicle) => [vehicle.plate_number, vehicle.plate_number_en]
    .flatMap((plate) => rentalPlateKeys(plate)
      .map((key) => [key, vehicle.rental_lessor_name ?? ''] as const))),
);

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
  lookup: Map<string, string>,
): RentalMatch {
  for (const key of rentalPlateKeys(plate)) {
    const lessorName = lookup.get(key);
    if (lessorName !== undefined) return { isRental: true, lessorName };
  }
  return { isRental: false, lessorName: '' };
}
