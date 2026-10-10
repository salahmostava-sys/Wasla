import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AdvanceInlineEntry } from '@modules/advances/components/AdvanceInlineEntry';
import { server } from './mocks/server';

describe('atomic quick advance creation', () => {
  it.each([
    ['ar', 'المبلغ (ر.س) *', 'حفظ'],
    ['en', 'Amount (SAR) *', 'Save'],
  ])('creates the advance and its full installment in one request in %s', async (lang, amountLabel, saveLabel) => {
    await i18n.changeLanguage(lang);
    const requests: { path: string | null; body: unknown }[] = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      requests.push({ path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return HttpResponse.json(1);
    }));
    const onSaved = vi.fn();
    render(<AdvanceInlineEntry employeeId="employee-1" onSaved={onSaved} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(amountLabel), { target: { value: '1250' } });
    fireEvent.click(screen.getByRole('button', { name: saveLabel, exact: true }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(requests).toEqual([{
      path: '/rest/v1/rpc/create_advance_with_installments',
      body: { p_request_id: expect.any(String), p_payload: expect.objectContaining({
        employee_id: 'employee-1', amount: 1250, monthly_amount: 1250, total_installments: 1,
      }) },
    }]);
  });

  it('blocks concurrent clicks and requires review after an uncertain creation response', async () => {
    await i18n.changeLanguage('en');
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const writes: unknown[] = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push(await request.json());
      await pending;
      return HttpResponse.json({ message: 'fixture unavailable' }, { status: 500 });
    }));
    const onSaved = vi.fn();
    render(<AdvanceInlineEntry employeeId="employee-1" onSaved={onSaved} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Amount (SAR) *'), { target: { value: '1250' } });
    const save = screen.getByRole('button', { name: 'Save', exact: true });
    fireEvent.click(save);
    fireEvent.click(save);
    try {
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(save).toBeDisabled();
    } finally { release(); }
    await screen.findByText('Close this form and refresh the advances list before trying again.');
    expect(save).toBeDisabled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(writes).toHaveLength(1);
  });
});
