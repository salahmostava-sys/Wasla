import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SparePart } from '@services/maintenanceService';
import { PurchaseModal } from './SparePartsTab';

vi.mock('@services/maintenanceService', () => ({
  maintenanceService: { updateSparePart: vi.fn(), createSparePart: vi.fn() },
}));

const part: SparePart = {
  id: 'part-1',
  name_ar: 'فلتر زيت',
  part_number: 'OF-1',
  stock_quantity: 4,
  min_stock_alert: 1,
  unit: 'قطعة',
  unit_cost: 25,
};

const renderModal = (props: { open: boolean; editing: SparePart | null }) => (
  <PurchaseModal {...props} onOpenChange={vi.fn()} onSaved={vi.fn()} />
);

const nameInput = () => document.getElementById('spare-part-name') as HTMLInputElement;

describe('PurchaseModal form reset', () => {
  it('fills the form from the part being edited, and clears it for a new purchase', () => {
    const { rerender } = render(renderModal({ open: true, editing: part }));
    expect(nameInput().value).toBe('فلتر زيت');

    rerender(renderModal({ open: false, editing: part }));
    rerender(renderModal({ open: true, editing: null }));
    expect(nameInput().value).toBe('');
  });

  it('discards unsaved typing when the dialog is reopened', () => {
    const { rerender } = render(renderModal({ open: true, editing: null }));
    fireEvent.change(nameInput(), { target: { value: 'إطار' } });
    expect(nameInput().value).toBe('إطار');

    rerender(renderModal({ open: false, editing: null }));
    rerender(renderModal({ open: true, editing: null }));
    expect(nameInput().value).toBe('');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
