import { render, screen, fireEvent } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { BulkAttendanceDialog } from './BulkAttendanceDialog';

const EMPLOYEES = [
  { id: 'emp-1', name: 'Ahmed Ali' },
  { id: 'emp-2', name: 'Sara Noor' },
];

function renderDialog(overrides: Partial<React.ComponentProps<typeof BulkAttendanceDialog>> = {}) {
  return render(
    <BulkAttendanceDialog
      open
      onOpenChange={vi.fn()}
      employees={EMPLOYEES}
      apps={[{ id: 'app-1', name: 'Jahez' }]}
      employeeApps={[]}
      isSaving={false}
      onSave={vi.fn()}
      {...overrides}
    />,
  );
}

describe('BulkAttendanceDialog', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('renders a translated title and description instead of raw i18n keys', () => {
    renderDialog();

    // `bulkAttendance`/`bulkAttendanceDesc` were undefined, so `t()` returned the key
    // and the sheet header read "bulkAttendance" literally.
    expect(screen.getByText(i18n.t('bulkAttendanceTitle'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('bulkAttendanceDesc'))).toBeInTheDocument();
    expect(screen.queryByText('bulkAttendance')).not.toBeInTheDocument();
    expect(screen.queryByText('bulkAttendanceDesc')).not.toBeInTheDocument();
  });

  it('renders the selected counter as text, not as a key', () => {
    renderDialog();

    expect(screen.getByText(i18n.t('selectedCount', { count: 0 }))).toBeInTheDocument();
    expect(screen.queryByText('selectedCount')).not.toBeInTheDocument();
  });

  it('updates the selected counter when a rider is picked', () => {
    renderDialog();

    fireEvent.click(screen.getByText('Ahmed Ali'));

    expect(screen.getByText(i18n.t('selectedCount', { count: 1 }))).toBeInTheDocument();
  });

  it('labels the search field and the application filter', () => {
    renderDialog();

    expect(screen.getByRole('searchbox', { name: i18n.t('searchByEmployeeName') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: new RegExp(i18n.t('filterByApplication')) })).toBeInTheDocument();
  });

  it('cannot save with nothing selected', () => {
    const onSave = vi.fn();
    renderDialog({ onSave });

    const save = screen.getByRole('button', { name: i18n.t('saveRecord') });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('renders in English without leaking Arabic copy', async () => {
    await i18n.changeLanguage('en');
    renderDialog();

    expect(screen.getByText('Record bulk attendance')).toBeInTheDocument();
    expect(screen.getByText('Selected: 0')).toBeInTheDocument();
  });
});
