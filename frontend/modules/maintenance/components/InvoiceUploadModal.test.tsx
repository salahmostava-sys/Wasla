import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InvoiceUploadModal } from './InvoiceUploadModal';

vi.mock('@services/storageService', () => ({
  storageService: {
    uploadInvoice: vi.fn(),
  },
}));

vi.mock('@services/maintenanceService', () => ({
  createInvoiceWithItems: vi.fn(),
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

describe('InvoiceUploadModal', () => {
  it('renders modal header correctly when open', () => {
    render(
      <InvoiceUploadModal
        open={true}
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    expect(screen.getByText(/رفع فاتورة صيانة/i)).toBeInTheDocument();
  });

  it('calls onOpenChange(false) when cancel button is clicked', () => {
    const onOpenChange = vi.fn();

    render(
      <InvoiceUploadModal
        open={true}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
