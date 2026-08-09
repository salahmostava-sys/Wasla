import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RestoreWriteOffDialog, WriteOffDialog } from './AdvanceWriteOffDialogs';

describe('advance write-off dialogs', () => {
  it('shows the debt context and lets the user cancel a write-off', () => {
    const onClose = vi.fn();
    render(<WriteOffDialog employeeName="أحمد السالم" remaining={4250} advanceIds={['advance-1']} onClose={onClose} onDone={vi.fn()} />);

    expect(screen.getByText('أحمد السالم')).toBeInTheDocument();
    expect(screen.getByText(/4,250\.00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('explains that restoring reactivates written-off advances', () => {
    render(<RestoreWriteOffDialog employeeName="أحمد السالم" advanceIds={['advance-1']} onClose={vi.fn()} onDone={vi.fn()} />);

    expect(screen.getByText(/إعادة تفعيل السلف المعدومة/)).toBeInTheDocument();
  });
});
