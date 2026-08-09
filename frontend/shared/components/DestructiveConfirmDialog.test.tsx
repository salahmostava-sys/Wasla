import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DestructiveConfirmDialog } from './DestructiveConfirmDialog';

describe('DestructiveConfirmDialog', () => {
  it('keeps a pending destructive action open and disables both choices', () => {
    const onConfirm = vi.fn();
    render(
      <DestructiveConfirmDialog
        open
        title="حذف السلفة"
        description="لا يمكن التراجع عن هذا الإجراء."
        confirmLabel="حذف نهائياً"
        pending
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إلغاء' })).toBeDisabled();
    const pendingButton = screen.getByRole('button', { name: 'جاري الحذف...' });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
