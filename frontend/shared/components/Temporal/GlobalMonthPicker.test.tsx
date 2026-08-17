import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, expect, it, beforeEach, afterAll } from 'vitest';
import i18n from '@app/i18n';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { TemporalProvider } from '@app/providers/TemporalContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import GlobalMonthPicker from './GlobalMonthPicker';

const renderPicker = () =>
  render(
    <LanguageProvider>
      <TemporalProvider>
        <GlobalMonthPicker />
      </TemporalProvider>
    </LanguageProvider>
  );

const monthInput = () => screen.getByLabelText(i18n.t('selectMonth')) as HTMLInputElement;

const setLanguage = async (lang: 'ar' | 'en') => {
  localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
  await i18n.changeLanguage(lang);
};

/** The chevron lucide-react rendered inside a button, e.g. "chevron-right". */
const chevronOf = (button: HTMLElement) =>
  button.querySelector('svg')?.getAttribute('class')?.match(/lucide-chevron-(left|right)/)?.[1];

describe('GlobalMonthPicker', () => {
  beforeEach(async () => {
    await setLanguage('ar');
  });

  afterAll(async () => {
    await setLanguage('ar');
  });

  it('renders the current month as the selected value', () => {
    renderPicker();

    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    expect(monthInput().value).toBe(expected);
  });

  it('steps to the previous month', () => {
    renderPicker();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('previousMonth') }));

    const prev = new Date();
    prev.setDate(1);
    prev.setMonth(prev.getMonth() - 1);
    const expected = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    expect(monthInput().value).toBe(expected);
  });

  it('steps to the next month', () => {
    renderPicker();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('nextMonth') }));

    const next = new Date();
    next.setDate(1);
    next.setMonth(next.getMonth() + 1);
    const expected = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    expect(monthInput().value).toBe(expected);
  });

  it('rolls the year over when stepping past December', () => {
    renderPicker();

    const input = monthInput();
    fireEvent.change(input, { target: { value: '2026-12' } });
    fireEvent.click(screen.getByRole('button', { name: i18n.t('nextMonth') }));

    expect(monthInput().value).toBe('2027-01');
  });

  it('exposes accessible names for every control in Arabic', () => {
    renderPicker();

    expect(screen.getByRole('button', { name: 'الشهر السابق' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الشهر القادم' })).toBeInTheDocument();
    expect(screen.getByLabelText('اختيار الشهر')).toBeInTheDocument();
  });

  it('exposes accessible names for every control in English', async () => {
    await setLanguage('en');
    renderPicker();

    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeInTheDocument();
    expect(screen.getByLabelText('Select month')).toBeInTheDocument();
  });

  it('points "previous" backwards along the timeline in each direction', async () => {
    const { unmount } = renderPicker();
    expect(chevronOf(screen.getByRole('button', { name: 'الشهر السابق' }))).toBe('right');
    expect(chevronOf(screen.getByRole('button', { name: 'الشهر القادم' }))).toBe('left');
    unmount();

    await setLanguage('en');
    renderPicker();
    expect(chevronOf(screen.getByRole('button', { name: 'Previous month' }))).toBe('left');
    expect(chevronOf(screen.getByRole('button', { name: 'Next month' }))).toBe('right');
  });

  it('keeps the month reachable on mobile widths', () => {
    const { container } = renderPicker();
    const root = container.firstElementChild as HTMLElement;

    // Batch A found the picker hidden below `sm`, which left mobile users with no
    // way to change the month every module reads from.
    expect(root.className).not.toMatch(/(^|\s)hidden(\s|$)/);

    // The label abbreviates instead of the control disappearing: a short variant
    // for narrow widths and a long one for `sm` and up, so the month is still
    // rendered — and still tappable — at 320px.
    const shortLabel = within(root).getByText(/\d{4}/, { selector: '.sm\\:hidden' });
    expect(shortLabel).toBeInTheDocument();
    expect(monthInput()).toBeInTheDocument();
  });

  it('keeps a single source of truth for the selected month', () => {
    render(
      <LanguageProvider>
        <TemporalProvider>
          <div data-testid="a"><GlobalMonthPicker /></div>
          <div data-testid="b"><GlobalMonthPicker /></div>
        </TemporalProvider>
      </LanguageProvider>
    );

    const inputs = screen.getAllByLabelText(i18n.t('selectMonth')) as HTMLInputElement[];
    expect(inputs).toHaveLength(2);

    fireEvent.change(inputs[0], { target: { value: '2026-05' } });

    // Both instances read the same TemporalContext — no second month state.
    expect(inputs[0].value).toBe('2026-05');
    expect(inputs[1].value).toBe('2026-05');
  });

  it('ignores malformed month values instead of corrupting the context', () => {
    renderPicker();

    const before = monthInput().value;
    fireEvent.change(monthInput(), { target: { value: '2026-13' } });

    expect(monthInput().value).toBe(before);
  });
});
