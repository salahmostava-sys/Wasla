import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeroUiRootProvider } from '@app/providers/HeroUiProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { DateRangeField, type DateRangeValue } from '@shared/components/ui/date-range-field';

/**
 * The property under test is the one HeroUI's DateRangePicker cannot provide: each
 * bound is independent and optional, so "from March onwards" and "up to March" are
 * both expressible. Every range filter in the app relies on that — see the component's
 * own comment — so these tests exist to stop a future "simplification" onto
 * DateRangePicker from quietly removing one-sided filtering.
 */

const renderRange = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <LanguageProvider>
        <HeroUiRootProvider>{ui}</HeroUiRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 6, 28, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** Segments are grouped per field: the first three belong to `start`. */
const daySegments = () => screen.getAllByRole('spinbutton', { name: /day|يوم/i });

const Harness = ({ initial }: { initial: DateRangeValue }) => {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DateRangeField
        value={value}
        onChange={setValue}
        startLabel="من"
        endLabel="إلى"
      />
      <output data-testid="start">{value.start || 'EMPTY'}</output>
      <output data-testid="end">{value.end || 'EMPTY'}</output>
    </>
  );
};

describe('DateRangeField independence of bounds', () => {
  it('renders both bounds with their own labels', () => {
    renderRange(
      <DateRangeField
        value={{ start: '2026-03-01', end: '2026-07-28' }}
        onChange={vi.fn()}
        startLabel="من"
        endLabel="إلى"
      />,
    );

    expect(screen.getByText('من')).toBeInTheDocument();
    expect(screen.getByText('إلى')).toBeInTheDocument();
    expect(daySegments()).toHaveLength(2);
  });

  it('accepts a start with no end — "from March onwards"', () => {
    renderRange(<Harness initial={{ start: '2026-03-01', end: '' }} />);

    expect(screen.getByTestId('start')).toHaveTextContent('2026-03-01');
    expect(screen.getByTestId('end')).toHaveTextContent('EMPTY');
  });

  it('accepts an end with no start — "up to March"', () => {
    renderRange(<Harness initial={{ start: '', end: '2026-03-01' }} />);

    expect(screen.getByTestId('start')).toHaveTextContent('EMPTY');
    expect(screen.getByTestId('end')).toHaveTextContent('2026-03-01');
  });

  it('changing one bound leaves the other untouched', () => {
    renderRange(<Harness initial={{ start: '2026-03-01', end: '2026-07-28' }} />);

    fireEvent.keyDown(daySegments()[0], { key: 'ArrowUp' });

    expect(screen.getByTestId('start')).toHaveTextContent('2026-03-02');
    expect(screen.getByTestId('end')).toHaveTextContent('2026-07-28');
  });

  it('commits one bound from empty while the other stays empty', () => {
    // The DateRangePicker failure mode: with an all-or-nothing value, filling one side
    // of an empty range yields no value at all. Here it yields exactly that side.
    // (A date only commits once every segment is filled, hence all three keystrokes.)
    renderRange(<Harness initial={{ start: '', end: '' }} />);

    for (const segment of screen.getAllByRole('spinbutton').slice(0, 3)) {
      fireEvent.keyDown(segment, { key: 'ArrowUp' });
    }

    expect(screen.getByTestId('start')).not.toHaveTextContent('EMPTY');
    expect(screen.getByTestId('end')).toHaveTextContent('EMPTY');
  });

  it('emits both keys on every change, so callers can spread the result', () => {
    const onChange = vi.fn();
    renderRange(
      <DateRangeField
        value={{ start: '2026-03-01', end: '2026-07-28' }}
        onChange={onChange}
        startLabel="من"
        endLabel="إلى"
      />,
    );

    fireEvent.keyDown(daySegments()[0], { key: 'ArrowUp' });

    expect(onChange).toHaveBeenCalledWith({ start: '2026-03-02', end: '2026-07-28' });
  });
});

/** Opens the calendar of the start (0) or end (1) field. */
const openCalendar = async (index: 0 | 1) => {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-slot="selector-button"]');
  fireEvent.click(buttons[index]);
  await screen.findByRole('grid');
};

const disabledDayCount = () =>
  document.querySelectorAll('[data-disabled="true"],[aria-disabled="true"]').length;

describe('DateRangeField bound constraints', () => {
  it('disables the days before the start in the end calendar', async () => {
    // Compared against an unconstrained calendar rather than against zero: the grid
    // always disables the adjacent-month spill days, so the bound's effect is the
    // DIFFERENCE, not the raw count.
    renderRange(<Harness initial={{ start: '', end: '2026-07-28' }} />);
    await openCalendar(1);
    const withoutStart = disabledDayCount();

    cleanup();

    renderRange(<Harness initial={{ start: '2026-07-15', end: '2026-07-28' }} />);
    await openCalendar(1);
    const withStart = disabledDayCount();

    // Selecting an inverted range from the calendar is not possible.
    expect(withStart).toBeGreaterThan(withoutStart);
  });

  it('does not block keyboard entry past a bound, and does not pretend to', () => {
    // Documenting the real limit: react-aria applies minValue/maxValue to the calendar
    // only. If this ever starts clamping, this test fails and the component comment —
    // which says an inverted range is discouraged, not prevented — needs updating.
    renderRange(<Harness initial={{ start: '2026-07-28', end: '2026-07-28' }} />);

    fireEvent.keyDown(daySegments()[1], { key: 'ArrowDown' });

    expect(screen.getByTestId('end')).toHaveTextContent('2026-07-27');
  });
});

describe('DateRangeField robustness', () => {
  it('survives malformed stored values on either side', () => {
    expect(() =>
      renderRange(
        <DateRangeField
          value={{ start: 'not-a-date', end: '2026-13-99' }}
          onChange={vi.fn()}
          startLabel="من"
          endLabel="إلى"
        />,
      ),
    ).not.toThrow();

    expect(daySegments()).toHaveLength(2);
  });

  it('does not emit while disabled', () => {
    const onChange = vi.fn();
    renderRange(
      <DateRangeField
        value={{ start: '2026-03-01', end: '2026-07-28' }}
        onChange={onChange}
        isDisabled
        startLabel="من"
        endLabel="إلى"
      />,
    );

    fireEvent.keyDown(daySegments()[0], { key: 'ArrowUp' });

    expect(onChange).not.toHaveBeenCalled();
  });
});
