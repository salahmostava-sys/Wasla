import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterAll } from 'vitest';
import i18n from '@app/i18n';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { OrdersMonthNavigator } from './OrdersMonthNavigator';

const renderNavigator = (props: Partial<React.ComponentProps<typeof OrdersMonthNavigator>> = {}) =>
  render(
    <LanguageProvider>
      <OrdersMonthNavigator
        label="يناير 2026"
        onPrev={vi.fn()}
        onNext={vi.fn()}
        {...props}
      />
    </LanguageProvider>
  );

/** The chevron lucide-react rendered inside a button, e.g. "chevron-right". */
const chevronOf = (button: HTMLElement) =>
  button.querySelector('svg')?.getAttribute('class')?.match(/lucide-chevron-(left|right)/)?.[1];

describe('OrdersMonthNavigator', () => {
  beforeEach(async () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'ar');
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'ar');
    await i18n.changeLanguage('ar');
  });

  it('renders label and triggers prev/next handlers', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();

    renderNavigator({ onPrev, onNext });

    expect(screen.getByText('يناير 2026')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(i18n.t('previousMonth')));
    fireEvent.click(screen.getByLabelText(i18n.t('nextMonth')));

    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('labels both step buttons in Arabic', () => {
    renderNavigator();

    expect(screen.getByRole('button', { name: 'الشهر السابق' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الشهر القادم' })).toBeInTheDocument();
  });

  it('labels both step buttons in English', async () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    await i18n.changeLanguage('en');

    renderNavigator({ label: 'January 2026' });

    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeInTheDocument();
  });

  it('points "previous" backwards along the timeline in RTL', () => {
    renderNavigator();

    // Arabic reads right-to-left, so the earlier month sits to the right.
    expect(chevronOf(screen.getByRole('button', { name: 'الشهر السابق' }))).toBe('right');
    expect(chevronOf(screen.getByRole('button', { name: 'الشهر القادم' }))).toBe('left');
  });

  it('points "previous" backwards along the timeline in LTR', async () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    await i18n.changeLanguage('en');

    renderNavigator({ label: 'January 2026' });

    expect(chevronOf(screen.getByRole('button', { name: 'Previous month' }))).toBe('left');
    expect(chevronOf(screen.getByRole('button', { name: 'Next month' }))).toBe('right');
  });
});
