import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Alert } from '@shared/lib/alertsBuilder';
import { AlertWorkflowDialog } from './AlertWorkflowDialog';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));

const alert: Alert = {
  id: 'res-emp-1', type: 'residency', entityName: 'أحمد محمد',
  dueDate: '2026-10-05', daysLeft: 1, severity: 'urgent', resolved: false,
};

describe('AlertWorkflowDialog', () => {
  it('names the assignee field so it can be reached by its visible label', () => {
    render(<AlertWorkflowDialog alert={alert} users={[]} saving={false} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'المسؤول' })).toBeInTheDocument();
  });

  it('locks the fields and keeps the dialog open while a save is pending', () => {
    const onClose = vi.fn();
    render(<AlertWorkflowDialog alert={alert} users={[]} saving onClose={onClose} onSave={vi.fn()} />);
    expect(screen.getByLabelText('حالة الإجراء')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('combobox', { name: 'المسؤول' })).toBeDisabled();
    expect(screen.getByLabelText('التكلفة المتوقعة (ر.س)')).toBeDisabled();
    expect(screen.getByLabelText('ملاحظة المتابعة')).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
