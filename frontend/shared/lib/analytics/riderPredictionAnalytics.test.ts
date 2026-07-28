import { describe, expect, it } from 'vitest';
import {
  buildRiderPredictionInputs,
  buildRiderPredictions,
  type RiderPredictionContext,
} from './riderPredictionAnalytics';

describe('riderPredictionAnalytics utility', () => {
  const referenceDate = new Date('2026-07-28T00:00:00Z');

  const mockContext: RiderPredictionContext = {
    employees: [
      { id: 'emp-1', name: 'أحمد علي' },
      { id: 'emp-2', name: 'خالد عمر' },
    ],
    orders: [
      { employee_id: 'emp-1', date: '2026-07-15', orders_count: 20 },
      { employee_id: 'emp-1', date: '2026-07-20', orders_count: 25 },
      { employee_id: 'emp-2', date: '2026-07-10', orders_count: 10 },
      { employee_id: 'emp-1', date: '2026-06-15', orders_count: 400 },
      { employee_id: 'emp-2', date: '2026-06-15', orders_count: 300 },
    ],
  };

  describe('buildRiderPredictionInputs', () => {
    it('calculates ordersThisMonthSoFar and historical month totals accurately', () => {
      const inputs = buildRiderPredictionInputs(mockContext, referenceDate);
      expect(inputs).toHaveLength(2);

      const emp1Input = inputs.find((i) => i.riderId === 'emp-1');
      expect(emp1Input).toBeDefined();
      expect(emp1Input?.ordersThisMonthSoFar).toBe(45);
      expect(emp1Input?.ordersLastMonth).toBe(400);
      expect(emp1Input?.daysPassedThisMonth).toBe(28);
      expect(emp1Input?.daysRemainingThisMonth).toBe(3);
    });
  });

  describe('buildRiderPredictions', () => {
    it('produces predictions sorted descending by predictedTotal', () => {
      const predictions = buildRiderPredictions(mockContext, referenceDate);
      expect(predictions).toHaveLength(2);
      expect(predictions[0].predictedTotal).toBeGreaterThanOrEqual(
        predictions[1].predictedTotal
      );
    });
  });
});
