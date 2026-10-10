import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { EditAdvanceModal } from '@modules/advances/components/AdvanceEditDialog';
import type { Advance } from '@modules/advances/types/advance.types';
import { server } from './mocks/server';
import { toast } from '@shared/components/ui/sonner';

const advance: Advance = {
  id: 'advance-1', employee_id: 'employee-1', amount: 1.01, monthly_amount: .34,
  total_installments: 3, first_deduction_month: '2026-11', disbursement_date: '2026-10-01',
  status: 'active', note: null, created_at: '2026-10-01T00:00:00Z',
};

describe('atomic advance editing', () => {
  beforeEach(async () => { vi.restoreAllMocks(); await i18n.changeLanguage('en'); });

  it('sends one atomic request with the original snapshot and closes only after acknowledgement', async () => {
    const requests: { method: string; path: string | null; body: unknown }[] = [];
    server.use(http.all('*/api/data', async ({ request }) => {
      requests.push({ method: request.method, path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return new HttpResponse(null, { status: 204 });
    }));
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={onClose} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Total amount (SAR)'), { target: { value: '1.02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
    expect(requests).toEqual([{
      method: 'POST', path: '/rest/v1/rpc/edit_advance_with_installments',
      body: { p_advance_id: advance.id,
        p_expected: { amount: 1.01, monthly_amount: .34, total_installments: 3,
          first_deduction_month: '2026-11', disbursement_date: '2026-10-01', status: 'active', note: null, attachment_url: null },
        p_payload: { amount: 1.02, monthly_amount: .34, first_deduction_month: '2026-11',
          disbursement_date: '2026-10-01', status: 'active', note: null, attachment_url: null } },
    }]);
  });

  it.each(['0', '-1', '0.001', '100000000'])('rejects unsafe amount %s before writing', async amount => {
    const requests: string[] = [];
    server.use(http.all('*/api/data', ({ request }) => { requests.push(request.method); return new HttpResponse(null, { status: 204 }); }));
    const onSaved = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Total amount (SAR)'), { target: { value: amount } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled());
    expect(requests).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('blocks a second save during the request and requires review after an uncertain response', async () => {
    const notifyError = vi.spyOn(toast, 'error').mockReturnValue('notification');
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const requests: string[] = [];
    server.use(http.all('*/api/data', async ({ request }) => {
      requests.push(request.method);
      await pending;
      return HttpResponse.json({ message: 'connection unavailable' }, { status: 500 });
    }));
    const onClose = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={onClose} onSaved={vi.fn()} />);
    const save = screen.getByRole('button', { name: 'Save Changes' });
    fireEvent.click(save);
    fireEvent.click(save);
    try {
      await waitFor(() => expect(requests).toHaveLength(1));
      expect(save).toBeDisabled();
    } finally { release(); }
    await screen.findByText('Close this dialog and refresh the advances list before trying again.');
    expect(onClose).not.toHaveBeenCalled();
    expect(save).toBeDisabled();
    expect(requests).toHaveLength(1);
    expect(notifyError).toHaveBeenCalledWith('Unable to confirm save', expect.objectContaining({ id: 'advance-edit', position: 'bottom-center' }));
  });
});
