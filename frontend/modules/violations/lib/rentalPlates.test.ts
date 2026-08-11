import { describe, expect, it } from 'vitest';
import { buildRentalPlateLookup, matchRentalPlate, rentalPlateKeys } from './rentalPlates';

const vehicles = [
  { plate_number: 'أ ب 9771', plate_number_en: 'A B 9771', rental_lessor_name: 'شركة الرياض للتأجير', rental_start_date: '2026-03-01', rental_end_date: '2026-07-31' },
  { plate_number: 'ط ب 8780', plate_number_en: null, rental_lessor_name: null, rental_start_date: '2026-03-01', rental_end_date: null },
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
    expect(matchRentalPlate('9771 ب أ', '2026-05-01', lookup)).toEqual({
      isRental: true,
      lessorName: 'شركة الرياض للتأجير',
    });
  });

  it('matches regardless of spacing', () => {
    expect(matchRentalPlate('أب9771', '2026-05-01', lookup).isRental).toBe(true);
  });

  it('matches the latin plate too', () => {
    expect(matchRentalPlate('A B 9771', '2026-05-01', lookup).lessorName).toBe('شركة الرياض للتأجير');
  });

  it('still reports a rented vehicle whose lessor was never recorded', () => {
    expect(matchRentalPlate('8780 ب ط', '2026-05-01', lookup)).toEqual({ isRental: true, lessorName: '' });
  });

  it('reports an owned vehicle as not rented', () => {
    expect(matchRentalPlate('د 5516', '2026-05-01', lookup)).toEqual({ isRental: false, lessorName: '' });
  });

  it('never matches a blank plate against a rented vehicle', () => {
    expect(matchRentalPlate(null, '2026-05-01', lookup).isRental).toBe(false);
  });

  it('does not route a ticket outside the rental period to the lessor', () => {
    expect(matchRentalPlate('9771 ب أ', '2026-08-01', lookup)).toEqual({ isRental: false, lessorName: '' });
  });
});
