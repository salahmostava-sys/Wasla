import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@services/supabase/client';
import { analyticsService } from './analyticsService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('analyticsService', () => {
  describe('getEmployeeName', () => {
    it('returns employee name when found in database', async () => {
      const mockSingle = vi.fn().mockResolvedValue({ data: { name: 'علي حسن' }, error: null });
      const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockSingle });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const name = await analyticsService.getEmployeeName('emp-1');
      expect(name).toBe('علي حسن');
    });

    it('returns null when employee is not found', async () => {
      const mockSingle = vi.fn().mockResolvedValue({ data: null, error: null });
      const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockSingle });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const name = await analyticsService.getEmployeeName('unknown');
      expect(name).toBeNull();
    });
  });

  describe('getRiderPredictionContext', () => {
    it('fetches sponsored employees and daily orders within range', async () => {
      const mockEmployees = [{ id: 'emp-1', name: 'أحمد' }];
      const mockOrders = [{ employee_id: 'emp-1', date: '2026-07-15', orders_count: 20 }];

      const mockEmployeesQuery = {
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockResolvedValue({ data: mockEmployees, error: null }),
        }),
      };

      const mockOrdersQuery = {
        select: vi.fn().mockReturnValue({
          gte: vi.fn().mockReturnValue({
            lte: vi.fn().mockResolvedValue({ data: mockOrders, error: null }),
          }),
        }),
      };

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'employees') return mockEmployeesQuery as never;
        if (table === 'daily_orders') return mockOrdersQuery as never;
        return {} as never;
      });

      const context = await analyticsService.getRiderPredictionContext(new Date('2026-07-28'));

      expect(context.employees).toEqual(mockEmployees);
      expect(context.orders).toEqual(mockOrders);
    });
  });
});
