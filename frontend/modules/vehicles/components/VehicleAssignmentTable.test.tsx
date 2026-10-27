import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import type { Assignment } from '../types/vehicleAssignment';
import { VehicleAssignmentTable } from './VehicleAssignmentTable';

const assignment: Assignment = {
  id: 'assignment-1', vehicle_id: 'vehicle-1', employee_id: 'employee-1',
  start_date: '2026-10-01', start_at: '2026-10-01T09:00:00Z', end_date: null,
  returned_at: '2026-10-03T12:00:00Z', notes: null, reason: null,
  vehicles: { plate_number: '1234 ABC', type: 'car' }, employees: { name: 'Test Rider' },
};

function renderTable(assignments = [assignment], hasActiveFilters = false, canEdit = true) {
  const actions = { onResetFilters: vi.fn(), onReturn: vi.fn(), onEditStartDate: vi.fn(), onDelete: vi.fn() };
  render(<MemoryRouter><LanguageProvider><ReactAriaRootProvider>
    <VehicleAssignmentTable assignments={assignments} loading={false} hasActiveFilters={hasActiveFilters}
      canEdit={canEdit} canDelete={canEdit} tableRef={null} {...actions} />
  </ReactAriaRootProvider></LanguageProvider></MemoryRouter>);
  return actions;
}

describe('vehicle assignment table localization', () => {
  beforeEach(() => localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en'));

  it('renders English headers, duration and returned status with named actions', () => {
    const actions = renderTable();
    expect(screen.getByRole('columnheader', { name: 'Vehicle' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Return Date' })).toBeInTheDocument();
    expect(screen.getByText('2 days 3 hours')).toBeInTheDocument();
    expect(screen.getByText('Returned')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit handover date for vehicle 1234 ABC' }));
    expect(actions.onEditStartDate).toHaveBeenCalledWith(assignment);
    fireEvent.click(screen.getByRole('button', { name: 'Delete assignment for vehicle 1234 ABC' }));
    expect(actions.onDelete).toHaveBeenCalledWith(assignment);
  });

  it('distinguishes filtered and empty results and can reset filters', () => {
    const actions = renderTable([], true);
    expect(screen.getByText('No matching assignments')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Filters' }));
    expect(actions.onResetFilters).toHaveBeenCalledOnce();
  });

  it('keeps Arabic labels and existing permission restrictions', () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'ar');
    renderTable([assignment], false, false);
    expect(screen.getByRole('columnheader', { name: 'المركبة' })).toBeInTheDocument();
    expect(screen.getByText('يومين 3 ساعات')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).queryByRole('button')).not.toBeInTheDocument();
  });
});
