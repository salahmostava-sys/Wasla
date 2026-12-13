import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LetterStampRejectDialog, LetterStampRequestDialog } from './LetterStampDialogs';

const listApprovers = vi.hoisted(() => vi.fn());

vi.mock('@services/letterService', () => ({
  letterService: { listApprovers },
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'u1' }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('LetterStampRequestDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits null approver and trimmed note by default and closes on success', async () => {
    listApprovers.mockResolvedValueOnce([{ id: 'mgr-1', name: 'المدير التنفيذي' }]);
    const onSubmit = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();

    renderWithQuery(
      <LetterStampRequestDialog
        open={true}
        pending={false}
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'إرسال طلب الختم' });
    await waitFor(() => expect(submitBtn).toBeEnabled());

    fireEvent.change(screen.getByLabelText('ملاحظة للمدير (اختياري)'), {
      target: { value: '  يرجى الاعتماد اليوم  ' },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(null, 'يرجى الاعتماد اليوم');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it('shows a warning and disables submission when no approvers are configured', async () => {
    listApprovers.mockResolvedValueOnce([]);
    const onSubmit = vi.fn().mockResolvedValue(true);

    renderWithQuery(
      <LetterStampRequestDialog
        open={true}
        pending={false}
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(await screen.findByText(/لا يوجد مدير/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرسال طلب الختم' })).toBeDisabled();
  });
});

describe('LetterStampRejectDialog', () => {
  it('requires a non-blank reason, submits trimmed text, and closes only on success', async () => {
    const onConfirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onOpenChange = vi.fn();

    renderWithQuery(
      <LetterStampRejectDialog
        open={true}
        letterNumber="2026/0007"
        pending={false}
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
      />,
    );

    const confirmBtn = screen.getByRole('button', { name: 'تأكيد الرفض' });
    expect(confirmBtn).toBeDisabled();

    const reasonInput = screen.getByLabelText('سبب الرفض');
    fireEvent.change(reasonInput, { target: { value: '   ' } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(reasonInput, { target: { value: '  يرجى تصحيح المبلغ  ' } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('يرجى تصحيح المبلغ'));
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
