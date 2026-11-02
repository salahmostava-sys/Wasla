import { render, screen, fireEvent } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { BulkAttendanceDialog } from './BulkAttendanceDialog';

const EMPLOYEES = [
  { id: 'emp-1', name: 'Ahmed Ali' },
  { id: 'emp-2', name: 'Sara Noor' },
];

/**
 * React Aria Components activates on *press*, which it derives from a whole
 * pointer sequence — a bare `fireEvent.click` leaves a Checkbox unselected.
 * jsdom does define `PointerEvent`, so react-aria takes its pointer path and
 * needs a matching down/up pair; the trailing click is what a real browser
 * would send afterwards. See shared/components/ui/dropdown-menu.test.tsx for
 * the same helper used against HeroUI, which is press-based for the same
 * reason (both wrap @react-aria/interactions).
 */
const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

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
  it('gives the date and time fields their visible accessible names', () => {
    renderDialog();
    expect(screen.getByLabelText('التاريخ')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('وقت الحضور')).toHaveAttribute('type', 'time');
    expect(screen.getByLabelText('وقت الانصراف')).toHaveAttribute('type', 'time');
  });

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

    press(screen.getByText('Ahmed Ali'));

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
