import { describe, expect, it } from 'vitest';
import { buildRentalPlateLookup, matchRentalPlate, rentalPlateKeys } from './rentalPlates';

const vehicles = [
  { plate_number: 'أ ب 9771', plate_number_en: 'A B 9771', rental_lessor_name: 'شركة الرياض للتأجير' },
  { plate_number: 'ط ب 8780', plate_number_en: null, rental_lessor_name: null },
];

describe('rentalPlateKeys', () => {
  it('returns a spaceless key and a reversed-order key', () => {
    expect(rentalPlateKeys('أ ب 9771')).toEqual(['أب9771', '9771بأ']);
  });

  it('returns nothing for a plate with no content, so it cannot match', () => {
    expect(rentalPlateKeys(null)).toEqual([]);
    expect(rentalPlateKeys('   ')).toEqual([]);
  });
});

describe('matchRentalPlate', () => {
  const lookup = buildRentalPlateLookup(vehicles);

  it('matches the report spelling against the fleet spelling', () => {
    // The report writes digits first; the fleet stores letters first.
    expect(matchRentalPlate('9771 ب أ', lookup)).toEqual({
      isRental: true,
      lessorName: 'شركة الرياض للتأجير',
    });
  });

  it('matches regardless of spacing', () => {
    expect(matchRentalPlate('أب9771', lookup).isRental).toBe(true);
  });

  it('matches the latin plate too', () => {
    expect(matchRentalPlate('A B 9771', lookup).lessorName).toBe('شركة الرياض للتأجير');
  });

  it('still reports a rented vehicle whose lessor was never recorded', () => {
    expect(matchRentalPlate('8780 ب ط', lookup)).toEqual({ isRental: true, lessorName: '' });
  });

  it('reports an owned vehicle as not rented', () => {
    expect(matchRentalPlate('د 5516', lookup)).toEqual({ isRental: false, lessorName: '' });
  });

  it('never matches a blank plate against a rented vehicle', () => {
    expect(matchRentalPlate(null, lookup).isRental).toBe(false);
  });
});
