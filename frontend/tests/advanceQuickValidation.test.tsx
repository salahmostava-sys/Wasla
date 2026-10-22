import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AdvanceInlineEntry } from '@modules/advances/components/AdvanceInlineEntry';
import { toast } from '@shared/components/ui/sonner';
import { server } from './mocks/server';

describe('quick advance monetary validation', () => {
  beforeEach(async () => { vi.restoreAllMocks(); await i18n.changeLanguage('en'); });

  it.each(['0.001', '100000000'])('rejects an unrepresentable amount %s under the field, before any financial request', async amount => {
    const notifyError = vi.spyOn(toast, 'error').mockReturnValue('notification');
    const writes: string[] = [];
    server.use(http.all('*/api/data', ({ request }) => {
      writes.push(request.method);
      return HttpResponse.json({ id: 'fixture-created' }, { status: 201 });
    }));
    const onSaved = vi.fn();
    render(<AdvanceInlineEntry employeeId="employee-1" onSaved={onSaved} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Amount (SAR) *'), { target: { value: amount } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    // The message sits under the amount field (DESIGN.md §4), not in a toast.
    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent(i18n.t('advanceInvalidAmount'));
    expect(screen.getByLabelText('Amount (SAR) *')).toHaveAttribute('aria-invalid', 'true');
    expect(notifyError).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });
});
