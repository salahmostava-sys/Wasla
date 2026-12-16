import { describe, expect, it, vi } from 'vitest';
import { employeeProfileService } from './employeeProfileService';

const from = vi.hoisted(() => vi.fn());
vi.mock('@services/supabase/client', () => ({ supabase: { from } }));

function query(dates: string[], error: Error | null = null) {
  return {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: dates.map(date => ({ date })), error }),
  };
}

describe('employee work dates', () => {
  it('filters each source and counts overlapping dates once, newest first', async () => {
    const attendance = query(['2026-01-03']);
    const shifts = query(['2026-02-01']);
    const orders = query(['2026-01-03', '2026-01-03']);
    from.mockReturnValueOnce(attendance).mockReturnValueOnce(shifts).mockReturnValueOnce(orders);
    const result = await employeeProfileService.getWorkHistory('e1', '2026-02-02');
    expect(attendance.in).toHaveBeenCalledWith('status', ['present', 'late']);
    expect(shifts.gt).toHaveBeenCalledWith('hours_worked', 0);
    expect(orders.gt).toHaveBeenCalledWith('orders_count', 0);
    for (const source of [attendance, shifts, orders]) {
      expect(source.eq).toHaveBeenCalledWith('employee_id', 'e1');
      expect(source.lte).toHaveBeenCalledWith('date', '2026-02-02');
    }
    expect(result.days).toEqual([
      { date: '2026-02-01', sources: ['profileWorkShifts'] },
      { date: '2026-01-03', sources: ['profileWorkAttendance', 'profileWorkOrders'] },
    ]);
  });

  it('keeps available days and flags a missing source', async () => {
    from.mockReturnValueOnce(query([], new Error('unavailable'))).mockReturnValueOnce(query([]))
      .mockReturnValueOnce(query(['2026-02-01']));
    const result = await employeeProfileService.getWorkHistory('e1', '2026-02-02');
    expect(result.missing).toEqual(['profileWorkAttendance']);
    expect(result.days).toHaveLength(1);
  });
});
