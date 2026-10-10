import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { RestoreWriteOffDialog, WriteOffDialog } from './AdvanceWriteOffDialogs';

describe('advance write-off dialogs', () => {
  it.each([
    ['ar', 'إلغاء', 'rtl'],
    ['en', 'Cancel', 'ltr'],
  ])('shows the debt context and lets the user cancel a write-off in %s', async (lang, cancelLabel, dir) => {
    await i18n.changeLanguage(lang);
    const onClose = vi.fn();
    render(<WriteOffDialog employeeName="أحمد السالم" remaining={4250} advanceIds={['advance-1']} onClose={onClose} onDone={vi.fn()} />);

    expect(screen.getByText('أحمد السالم')).toBeInTheDocument();
    expect(screen.getByText(/4,250\.00/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAttribute('dir', dir);
    fireEvent.click(screen.getByRole('button', { name: cancelLabel }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ['ar', /إعادة تفعيل السلف المعدومة/],
    ['en', /Written-off advances will be reactivated/],
  ])('explains that restoring reactivates written-off advances in %s', async (lang, explanation) => {
    await i18n.changeLanguage(lang);
    render(<RestoreWriteOffDialog employeeName="أحمد السالم" advanceIds={['advance-1']} onClose={vi.fn()} onDone={vi.fn()} />);

    expect(screen.getByText(explanation)).toBeInTheDocument();
  });
});
