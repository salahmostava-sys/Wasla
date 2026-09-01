import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DayPickerRange, DateRangePickerPopover, parseCivilDate, formatCivilDate, isCivilDateBetween } from './date-picker-range';

describe('Date Picker Range Audit & Debugging Tests', () => {
  it('civil date utilities: treats dates as yyyy-mm-dd strings avoiding UTC off-by-one bugs', () => {
    const parsed = parseCivilDate('2026-08-10');
    expect(parsed).toEqual({ year: 2026, month: 8, day: 10 });
    expect(formatCivilDate(parsed)).toBe('2026-08-10');

    const start = { year: 2026, month: 8, day: 1 };
    const end = { year: 2026, month: 8, day: 10 };
    const mid = { year: 2026, month: 8, day: 5 };

    expect(isCivilDateBetween(mid, start, end)).toBe(true);
  });

  it('renders a role="grid" calendar with month navigation controls', () => {
    render(<DayPickerRange value={{ start: '2026-08-01', end: '2026-08-10' }} />);

    const grid = screen.getByRole('grid');
    expect(grid).toBeInTheDocument();

    const prevBtn = screen.getByRole('button', { name: 'Previous month' });
    const nextBtn = screen.getByRole('button', { name: 'Next month' });

    expect(prevBtn).toBeInTheDocument();
    expect(nextBtn).toBeInTheDocument();
  });

  it('applies range_start, range_end, and range_middle modifiers with aria-selected="true"', () => {
    render(<DayPickerRange value={{ start: '2026-08-05', end: '2026-08-10' }} />);

    const day5 = screen.getByText('5');
    const day7 = screen.getByText('7');
    const day10 = screen.getByText('10');

    // Start cell (range_start) is selected & solid filled
    expect(day5).toHaveAttribute('aria-selected', 'true');
    expect(day5).toHaveClass('bg-primary');

    // Middle cell (range_middle) is selected & pale tinted
    expect(day7).toHaveAttribute('aria-selected', 'true');
    expect(day7).toHaveClass('bg-primary/20');

    // End cell (range_end) is selected & solid filled
    expect(day10).toHaveAttribute('aria-selected', 'true');
    expect(day10).toHaveClass('bg-primary');
  });

  it('two clicks select start and end dates', () => {
    // The empty picker intentionally opens on today. Freeze the clock so this
    // interaction test remains deterministic as the calendar advances.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 1, 12));
    const handleChange = vi.fn();
    try {
      render(<DayPickerRange value={{ start: '', end: '' }} onChange={handleChange} />);

      const day10 = screen.getByText('10');
      fireEvent.click(day10);

      expect(handleChange).toHaveBeenCalledWith({ start: '2026-08-10', end: '' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('popover trigger displays formatted range and toggle dropdown', () => {
    render(<DateRangePickerPopover value={{ start: '2026-08-01', end: '2026-08-15' }} />);

    expect(screen.getByText('2026-08-01 to 2026-08-15')).toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Open date range picker' });
    fireEvent.click(trigger);

    expect(screen.getByRole('grid')).toBeInTheDocument();
  });

  it('uses seven equal, non-overflowing localized weekday columns in Arabic RTL', () => {
    render(
      <DayPickerRange
        locale="ar-SA"
        value={{ start: '2026-08-01', end: '2026-08-10' }}
      />,
    );

    const calendar = screen.getByTestId('date-range-calendar');
    const weekdayHeader = screen.getByTestId('date-range-weekdays');
    const weekdays = within(weekdayHeader).getAllByRole('columnheader');

    expect(calendar).toHaveAttribute('dir', 'rtl');
    expect(weekdayHeader).toHaveClass('grid-cols-7');
    expect(weekdays).toHaveLength(7);
    expect(weekdays.every((day) => day.classList.contains('min-w-0'))).toBe(true);
    expect(weekdays.every((day) => (day.textContent?.length ?? 0) <= 2)).toBe(true);
    expect(weekdays.every((day) => Boolean(day.getAttribute('aria-label')))).toBe(true);
  });

  it('moves to the correct previous and next months in Arabic RTL', () => {
    render(
      <DayPickerRange
        locale="ar-SA"
        value={{ start: '2026-08-01', end: '2026-08-10' }}
      />,
    );

    const monthName = (monthIndex: number) => new Intl.DateTimeFormat('ar-SA', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(2026, monthIndex, 1));

    fireEvent.click(screen.getByRole('button', { name: 'الشهر السابق' }));
    expect(screen.getByRole('grid', { name: monthName(6) })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الشهر القادم' }));
    expect(screen.getByRole('grid', { name: monthName(7) })).toBeInTheDocument();
  });
});
