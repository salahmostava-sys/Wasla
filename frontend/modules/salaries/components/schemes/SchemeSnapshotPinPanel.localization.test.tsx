import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { SchemeSnapshotPinPanel } from './SchemeSnapshotPinPanel';

describe('salary snapshot localization preserves month identifiers', () => {
  beforeEach(async () => { await i18n.changeLanguage('ar'); });

  it.each([
    ['ar', 'يناير', 'فبراير', 'تثبيت المحدد (1)'],
    ['en', 'January', 'February', 'Pin selected (1)'],
  ] as const)('keeps pin/unpin callbacks unchanged in %s', async (language, january, february, pinLabel) => {
    await i18n.changeLanguage(language);
    const onMonthActivate = vi.fn();
    const onPinSelected = vi.fn();
    const props = {
      year: 2026, onYearChange: vi.fn(), yearMonths: ['2026-01', '2026-02'],
      selectedMonths: ['2026-02'], pinnedMonthYears: ['2026-01'], snapshotBusy: false,
      onMonthActivate, onPinSelected, onClearSelection: vi.fn(), totalPinnedLabelCount: 1,
    };
    const { rerender } = render(<SchemeSnapshotPinPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: january }));
    fireEvent.click(screen.getByRole('button', { name: february }));
    expect(onMonthActivate.mock.calls).toEqual([['2026-01', true], ['2026-02', false]]);
    fireEvent.click(screen.getByRole('button', { name: pinLabel }));
    expect(onPinSelected).toHaveBeenCalledOnce();
    rerender(<SchemeSnapshotPinPanel {...props} snapshotBusy />);
    expect(screen.getByRole('button', { name: january })).toBeDisabled();
    expect(screen.getByRole('button', { name: pinLabel })).toBeDisabled();
  });
});
