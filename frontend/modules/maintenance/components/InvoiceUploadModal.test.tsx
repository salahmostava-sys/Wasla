import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
  function EditableInvoice() {
    const [open, setOpen] = useState(true);
    return <><button onClick={() => setOpen(true)}>فتح الفاتورة</button><InvoiceUploadModal open={open} onOpenChange={setOpen} onSaved={vi.fn()} /></>;
  }

  it('keeps the draft when dismissal is cancelled and clears it only after explicit discard', () => {
    render(<EditableInvoice />);
    fireEvent.change(screen.getByPlaceholderText('مثال: INV-2026-014'), { target: { value: 'INV-DEMO-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    let confirmation = screen.getByRole('dialog', { name: 'تجاهل تغييرات الفاتورة؟' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'متابعة التعديل' }));
    expect(screen.getByPlaceholderText('مثال: INV-2026-014')).toHaveValue('INV-DEMO-01');
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    confirmation = screen.getByRole('dialog', { name: 'تجاهل تغييرات الفاتورة؟' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تجاهل التغييرات' }));
    fireEvent.click(screen.getByRole('button', { name: 'فتح الفاتورة' }));
    expect(screen.getByPlaceholderText('مثال: INV-2026-014')).toHaveValue('');
  });

  it('gives every invoice item control a purpose-specific accessible name', () => {
    render(<InvoiceUploadModal open onOpenChange={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: /رقم الفاتورة/ })).toBeInTheDocument();
    const fileInput = document.querySelector('input[type="file"]');
    if (!fileInput) throw new Error('Invoice file input is missing');
    fireEvent.change(fileInput, { target: { files: [new File(['fixture'], 'invoice.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByRole('spinbutton', { name: 'كمية البند 1' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'سعر البند 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حذف البند 1' })).toBeInTheDocument();
  });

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
