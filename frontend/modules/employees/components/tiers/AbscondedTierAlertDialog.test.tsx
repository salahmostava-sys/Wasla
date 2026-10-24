import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AbscondedTierReviewDialog } from './TierPageSections';

describe('AbscondedTierReviewDialog', () => {
  const consoleError = vi.spyOn(console, 'error');
  afterEach(() => consoleError.mockClear());

  it('renders its multi-paragraph body without nesting <p> inside <p>', () => {
    render(
      <AbscondedTierReviewDialog
        open
        alerts={[{ name: 'أحمد السيد', simNumber: '0551234567', vehiclePlate: 'أ ب ج 1234', tierIds: ['t1'], employeeId: 'e1' }]}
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
