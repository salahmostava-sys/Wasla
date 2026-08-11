import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ResolveViolationModal from './ResolveViolationModal';

describe('ResolveViolationModal', () => {
  const defaultForm = {
    amount: '150',
    incident_date: '2026-03-01',
    note: 'ملاحظة المخالفة',
    apply_month: '2026-03',
    payment_status: 'unpaid' as const,
  };

  it('renders modal header and input values', () => {
    render(
      <ResolveViolationModal
        editDialogOpen={true}
        setEditDialogOpen={vi.fn()}
        editForm={defaultForm}
        setEditForm={vi.fn()}
        editSaving={false}
        handleSaveEdit={vi.fn()}
        perms={{ can_edit: true, can_delete: true }}
      />
    );

    expect(screen.getByText('تعديل المخالفة')).toBeInTheDocument();
    expect(screen.getByDisplayValue('150')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-03-01')).toBeInTheDocument();
    expect(screen.getByDisplayValue('ملاحظة المخالفة')).toBeInTheDocument();
  });

  it('calls handleSaveEdit when submit button is clicked', () => {
    const handleSaveEdit = vi.fn();

    render(
      <ResolveViolationModal
        editDialogOpen={true}
        setEditDialogOpen={vi.fn()}
        editForm={defaultForm}
        setEditForm={vi.fn()}
        editSaving={false}
        handleSaveEdit={handleSaveEdit}
        perms={{ can_edit: true, can_delete: true }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /حفظ/i }));
    expect(handleSaveEdit).toHaveBeenCalledOnce();
  });

  it('disables save button when editSaving is true', () => {
    render(
      <ResolveViolationModal
        editDialogOpen={true}
        setEditDialogOpen={vi.fn()}
        editForm={defaultForm}
        setEditForm={vi.fn()}
        editSaving={true}
        handleSaveEdit={vi.fn()}
        perms={{ can_edit: true, can_delete: true }}
      />
    );

    expect(screen.getByRole('button', { name: '...' })).toBeDisabled();
  });
});
