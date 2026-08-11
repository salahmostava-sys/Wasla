import { describe, expect, it } from 'vitest';
import { getAvailableVehicles } from './vehicleAvailability';

describe('getAvailableVehicles', () => {
  const vehicles = [
    { id: 'free', status: 'active' },
    { id: 'with-rider', status: 'active' },
    { id: 'rented', status: 'active' },
    { id: 'maintenance', status: 'maintenance' },
  ];

  it('excludes vehicles that have an active rider or rental custody record', () => {
    const result = getAvailableVehicles(
      vehicles,
      [{ vehicle_id: 'with-rider', end_date: null, returned_at: null }],
      [{ vehicle_id: 'rented', end_date: null, returned_at: null }],
    );

    expect(result.map((vehicle) => vehicle.id)).toEqual(['free']);
  });

  it('makes a vehicle available again after its custody record is closed', () => {
    const result = getAvailableVehicles(
      vehicles,
      [{ vehicle_id: 'with-rider', end_date: '2026-08-11', returned_at: null }],
      [{ vehicle_id: 'rented', end_date: null, returned_at: '2026-08-11T12:00:00Z' }],
    );

    expect(result.map((vehicle) => vehicle.id)).toEqual(['free', 'with-rider', 'rented']);
  });
});
