import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AdvanceInlineEntry } from '@modules/advances/components/AdvanceInlineEntry';
import { toast } from '@shared/components/ui/sonner';
import { server } from './mocks/server';

describe('quick advance monetary validation', () => {
  beforeEach(async () => { vi.restoreAllMocks(); await i18n.changeLanguage('en'); });

  it.each(['0.001', '100000000'])('rejects an unrepresentable amount %s before any financial request', async amount => {
    const notifyError = vi.spyOn(toast, 'error').mockReturnValue('notification');
    const writes: string[] = [];
    server.use(http.all('*/api/data', ({ request }) => {
      writes.push(request.method);
      return HttpResponse.json({ id: 'fixture-created' }, { status: 201 });
    }));
    const onSaved = vi.fn();
    render(<AdvanceInlineEntry employeeId="employee-1" onSaved={onSaved} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Amount (SAR) *'), { target: { value: amount } });
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(writes).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });
});
