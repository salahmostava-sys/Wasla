import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardTargetPacingCard } from './DashboardTargetPacingCard';

const renderCard = (monthYear: string, totalOrders = 0) =>
  render(
    <DashboardTargetPacingCard
      monthYear={monthYear}
      totalOrders={totalOrders}
      totalTargetOrders={1000}
      dailyRunRate={0}
      projectedOrders={null}
    />,
  );

describe('DashboardTargetPacingCard month state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T09:00:00+03:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads a future month as not started rather than ended', () => {
    renderCard('2026-12');

    expect(screen.getAllByText(/لم يبدأ الشهر بعد/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/انتهت الفترة الزمنية للشهر/)).not.toBeInTheDocument();
    // The required-rate tile must not claim the target was met or the month ended either.
    expect(screen.queryByText(/تم تحقيق الهدف أو انتهى الشهر/)).not.toBeInTheDocument();
  });

  it('still reads a finished past month as ended', () => {
    renderCard('2026-10');

    expect(screen.getByText(/انتهت الفترة الزمنية للشهر/)).toBeInTheDocument();
    expect(screen.queryByText(/لم يبدأ الشهر بعد/)).not.toBeInTheDocument();
  });
});
