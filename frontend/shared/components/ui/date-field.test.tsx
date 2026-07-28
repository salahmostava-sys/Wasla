import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeroUiRootProvider } from '@app/providers/HeroUiProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { Dialog, DialogContent, DialogTitle } from '@shared/components/ui/dialog';
import { DateField } from '@shared/components/ui/date-field';

/**
 * DateField's job is to let the app keep speaking `yyyy-MM-dd` strings while HeroUI
 * speaks DateValue objects. These tests cover that boundary and the two things that
 * would otherwise break silently: a value HeroUI's parser rejects, and the calendar
 * portalling outside a Radix dialog.
 *
 * WalletTransactionModal.test.tsx covers the same component at screen level; this
 * file covers the contract itself, including inputs no screen would deliberately
 * produce but real data does.
 */

const renderField = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <LanguageProvider>
        <HeroUiRootProvider>{ui}</HeroUiRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );

/** Mirrors the wallet modal's harness — HeroUI's calendar needs both of these. */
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

const segmentText = () =>
  screen
    .getAllByRole('spinbutton')
    .map((segment) => segment.textContent ?? '')
    .join('');

describe('DateField value contract', () => {
  it('renders a yyyy-MM-dd string as day/month/year segments', () => {
    renderField(<DateField label="التاريخ" value="2026-07-28" onChange={vi.fn()} />);

    expect(screen.getByText('التاريخ')).toBeInTheDocument();
    expect(segmentText()).toContain('2026');
    expect(segmentText()).toContain('28');
  });

  it('emits a yyyy-MM-dd string back, never a DateValue object', () => {
    const onChange = vi.fn();
    renderField(<DateField value="2026-07-28" onChange={onChange} label="التاريخ" />);

    fireEvent.keyDown(screen.getByRole('spinbutton', { name: /day|يوم/i }), { key: 'ArrowDown' });

    expect(onChange).toHaveBeenCalledWith('2026-07-27');
    // A DateValue leaking out would break every caller that stores or posts this.
    expect(typeof onChange.mock.calls[0][0]).toBe('string');
  });

  it('round-trips a controlled value without drift', () => {
    const Harness = () => {
      const [value, setValue] = useState('2026-07-28');
      return (
        <>
          <DateField value={value} onChange={setValue} label="التاريخ" />
          <output data-testid="current">{value}</output>
        </>
      );
    };

    renderField(<Harness />);
    fireEvent.keyDown(screen.getByRole('spinbutton', { name: /day|يوم/i }), { key: 'ArrowUp' });

    expect(screen.getByTestId('current')).toHaveTextContent('2026-07-29');
  });

  it('treats an empty string as no date selected', () => {
    renderField(<DateField value="" onChange={vi.fn()} label="التاريخ" />);

    // Segments render as placeholders; nothing is committed.
    expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0);
    expect(segmentText()).not.toContain('2026');
  });
});

describe('DateField parse guard', () => {
  // parseDate throws on all of these. Unguarded, one bad row blanks the screen.
  it.each(['not-a-date', '28/07/2026', '2026-13-45', '2026-07', '2026-07-28T00:00:00Z'])(
    'renders %s as empty instead of throwing',
    (value) => {
      expect(() =>
        renderField(<DateField value={value} onChange={vi.fn()} label="التاريخ" />),
      ).not.toThrow();

      expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0);
    },
  );

  it('ignores an unparsable min/max instead of failing the field', () => {
    expect(() =>
      renderField(
        <DateField
          value="2026-07-28"
          onChange={vi.fn()}
          minValue="rubbish"
          maxValue=""
          label="التاريخ"
        />,
      ),
    ).not.toThrow();

    expect(segmentText()).toContain('2026');
  });
});

/** HeroUI's calendar trigger carries no accessible name, so it is found by slot. */
const openCalendar = () => {
  const button = document.querySelector<HTMLButtonElement>('[data-slot="selector-button"]');
  if (!button) throw new Error('HeroUI calendar selector button was not rendered');
  fireEvent.click(button);
};

describe('DateField inside a Radix dialog', () => {
  it('portals the calendar into the dialog, not outside its a11y boundary', async () => {
    renderField(
      <Dialog open>
        <DialogContent>
          <DialogTitle>سجل معاملة</DialogTitle>
          <DateField value="2026-07-28" onChange={vi.fn()} label="التاريخ" />
        </DialogContent>
      </Dialog>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'سجل معاملة' });
    openCalendar();
    const grid = await screen.findByRole('grid');

    // Radix marks everything outside the dialog aria-hidden and traps focus there, so
    // a calendar portalled to document.body is invisible to AT and unreachable.
    // The wrapper finds the dialog on its own — no portalContainer prop at the call site.
    expect(dialog).toContainElement(grid);
    expect(grid.closest('[aria-hidden="true"]')).toBeNull();
    expect(within(dialog).getByRole('grid')).toBeInTheDocument();
  });

  it('still opens when there is no dialog to portal into', async () => {
    renderField(<DateField value="2026-07-28" onChange={vi.fn()} label="التاريخ" />);

    openCalendar();

    expect(await screen.findByRole('grid')).toBeInTheDocument();
  });
});

describe('DateField disabled state', () => {
  it('does not emit changes while disabled', () => {
    const onChange = vi.fn();
    renderField(<DateField value="2026-07-28" onChange={onChange} isDisabled label="التاريخ" />);

    fireEvent.keyDown(screen.getAllByRole('spinbutton')[0], { key: 'ArrowDown' });

    expect(onChange).not.toHaveBeenCalled();
  });
});
