import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { OrderImportBatch } from '@services/performanceService';
import { OrdersImportHistorySummary } from './OrdersImportHistorySummary';

const batch: OrderImportBatch = {
  id: 'batch-1',
  month_year: '2026-05',
  source_type: 'excel',
  file_name: 'orders-may.xlsx',
  status: 'completed',
  total_rows: 10,
  imported_rows: 10,
  skipped_rows: 0,
  error_count: 0,
  error_summary: null,
  started_at: '2026-05-01T00:00:00Z',
  completed_at: '2026-05-01T00:01:00Z',
};

describe('OrdersImportHistorySummary delete confirmation', () => {
  it('deletes an import batch only after confirming in the app dialog', async () => {
    await i18n.changeLanguage('ar');
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<OrdersImportHistorySummary batches={[batch]} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: /سجل عمليات الاستيراد الأخيرة/u }));
    fireEvent.click(screen.getByRole('button', { name: 'حذف السجل' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmImportBatchDeleteDescription', { name: 'orders-may.xlsx' }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'حذف السجل' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(onDelete).toHaveBeenCalledWith('batch-1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
