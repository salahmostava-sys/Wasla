import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AbscondedTierAlertDialog } from './TierPageSections';

describe('AbscondedTierAlertDialog', () => {
  const consoleError = vi.spyOn(console, 'error');
  afterEach(() => consoleError.mockClear());

  it('renders its multi-paragraph body without nesting <p> inside <p>', () => {
    render(
      <AbscondedTierAlertDialog
        alert={{ name: 'أحمد السيد', simNumber: '0551234567', vehiclePlate: 'أ ب ج 1234' } as never}
        canEdit
        updating={false}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog')).toHaveTextContent('0551234567');
    const nestingWarnings = consoleError.mock.calls.filter((args) => String(args[0]).includes('validateDOMNesting'));
    expect(nestingWarnings).toEqual([]);
    // The description is still wired to the dialog for assistive technology.
    const describedBy = screen.getByRole('dialog').getAttribute('aria-describedby');
    expect(describedBy && document.getElementById(describedBy)?.tagName).toBe('DIV');
  });
});
