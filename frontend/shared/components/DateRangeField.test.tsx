/**
 * The two things that would go wrong silently: the calendar coming up in English
 * inside an Arabic app, and the start/end pair not landing back on the from/to state
 * every adopting filter already keeps.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DateRangeField } from './DateRangeField';

const language = { current: 'ar' };

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { get language() { return language.current; } },
  }),
}));

describe('DateRangeField', () => {
  it('names months in the UI language, not in English', () => {
    language.current = 'ar';
    render(<DateRangeField from="2026-03-10" to="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'dateRangeOpenPicker' }));

    // Intl gives "مارس" for March in Arabic; the hardcoded list this replaced said "March".
    const grid = screen.getByRole('grid');
    expect(grid.getAttribute('aria-label')).toContain('مارس');
    expect(grid.getAttribute('aria-label')).not.toContain('March');
  });

  it('follows the language when it changes', () => {
    language.current = 'en';
    render(<DateRangeField from="2026-03-10" to="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'dateRangeOpenPicker' }));
    expect(screen.getByRole('grid').getAttribute('aria-label')).toContain('March');
  });

  it('hands the picked range back as from/to, which is what callers store', () => {
    language.current = 'ar';
    const onChange = vi.fn();
    render(<DateRangeField from="" to="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'dateRangeOpenPicker' }));

    const firstDay = screen.getAllByRole('gridcell').find((cell) => cell.textContent?.trim() === '1');
    expect(firstDay, 'calendar rendered no day cells').toBeTruthy();
    fireEvent.click(firstDay!);

    expect(onChange).toHaveBeenCalledTimes(1);
    const arg = onChange.mock.calls[0][0];
    expect(Object.keys(arg).sort()).toEqual(['from', 'to']);
    expect(arg.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // First click opens a range; the end stays empty until the second click.
    expect(arg.to).toBe('');
  });
});
