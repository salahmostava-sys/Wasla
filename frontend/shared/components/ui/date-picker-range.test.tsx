import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DayPickerRange, DateRangePickerPopover, parseCivilDate, formatCivilDate, isCivilDateBetween } from './date-picker-range';

describe('Date Picker Range Audit & Debugging Tests', () => {
  it.each(['Enter', ' '])('does not treat %s on month navigation as a date selection', (key) => {
    const onChange = vi.fn();
    render(<DayPickerRange value={{ start: '2026-10-06', end: '2026-10-08' }} onChange={onChange} />);
    const next = screen.getByRole('button', { name: 'Next month' });
    expect(fireEvent.keyDown(next, { key })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('commits a typed date on blur without changing the other bound or opening the calendar', () => {
    const onChange = vi.fn();
    render(<DateRangePickerPopover editable value={{ start: '2026-08-01', end: '2026-08-15' }} onChange={onChange} />);
    const start = screen.getByRole('textbox', { name: 'From' });
    fireEvent.change(start, { target: { value: '2026-08-05' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(start);
    expect(onChange).toHaveBeenCalledWith({ start: '2026-08-05', end: '2026-08-15' });
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it.each(['2026-02-30', '2026-13-01', '2026-08', '2026-08-20'])('rejects invalid or reversed typed start date %s', (typed) => {
    const onChange = vi.fn();
    render(<DateRangePickerPopover editable value={{ start: '2026-08-01', end: '2026-08-15' }} onChange={onChange} />);
    const start = screen.getByRole('textbox', { name: 'From' });
    fireEvent.change(start, { target: { value: typed } });
    fireEvent.keyDown(start, { key: 'Enter' });
    expect(start).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('allows clearing one bound and synchronizes typed fields with calendar changes', () => {
    const onChange = vi.fn();
    const { rerender } = render(<DateRangePickerPopover editable value={{ start: '2026-08-01', end: '2026-08-15' }} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'To' }), { target: { value: '' } });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'To' }), { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith({ start: '2026-08-01', end: '' });
    rerender(<DateRangePickerPopover editable value={{ start: '2026-09-02', end: '2026-09-18' }} onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'From' })).toHaveValue('2026-09-02');
    expect(screen.getByRole('textbox', { name: 'To' })).toHaveValue('2026-09-18');
  });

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
    const handleChange = vi.fn();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 7, 15, 12, 0, 0));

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

    const trigger = screen.getByRole('button', { name: 'Open date range picker' });
    expect(trigger).toHaveTextContent('2026-08-01');
    expect(trigger).toHaveTextContent('2026-08-15');
    fireEvent.click(trigger);

    expect(screen.getByRole('grid')).toBeInTheDocument();
  });

  it('closes the calendar with Escape and restores focus to its trigger', () => {
    render(<DateRangePickerPopover value={{ start: '2026-08-01', end: '2026-08-15' }} />);
    const trigger = screen.getByRole('button', { name: 'Open date range picker' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' });
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps clearing the range independent of opening the calendar', () => {
    const onChange = vi.fn();
    render(<DateRangePickerPopover value={{ start: '2026-08-01', end: '2026-08-15' }} onChange={onChange} />);
    const clear = screen.getByRole('button', { name: 'Clear date range' });
    expect(clear.parentElement?.closest('button, [role="button"]')).toBeNull();
    fireEvent.click(clear);
    expect(onChange).toHaveBeenCalledWith({ start: '', end: '' });
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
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

describe('normalizeTypedDate', () => {
  it('turns Arabic digits and slash separators into an ISO date', async () => {
    const { normalizeTypedDate } = await import('./date-picker-range');
    expect(normalizeTypedDate('٢٠٢٦/١٠/٢٤')).toBe('2026-10-24');
    expect(normalizeTypedDate(' 2026.10.24 ')).toBe('2026-10-24');
    expect(normalizeTypedDate('2026-10-24')).toBe('2026-10-24');
  });
});
