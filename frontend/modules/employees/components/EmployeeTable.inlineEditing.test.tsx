import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { EmployeeDetailedTable } from './EmployeeTable';
import { ALL_COLUMNS, type ColKey } from '../lib/employeeColumns';
import type { Employee } from '../types/employee.types';
import type { EmployeeTableContextValue } from '../context/EmployeeTableContext';

vi.mock('@modules/employees/hooks/useActiveApps', () => ({
  useActiveApps: () => ({ data: [{ id: 'app-1', name: 'Wasla' }, { id: 'app-2', name: 'Hunger' }] }),
}));

vi.mock('@shared/hooks/useCommercialRecords', () => ({
  useCommercialRecords: () => ({ recordNames: ['CR-1'] }),
}));

const employee: Employee = {
  id: 'employee-1',
  name: 'أحمد علي',
  name_en: 'Ahmed Ali',
  national_id: '1234567890',
  job_title: 'Driver',
  city: 'jeddah',
  cities: ['jeddah'],
  phone: '0500000000',
  nationality: 'Saudi',
  platform_apps: [{ id: 'app-1', name: 'Wasla' }],
  commercial_record: 'CR-1',
  sponsorship_status: 'sponsored',
  status: 'active',
  join_date: '2025-01-01',
  birth_date: '1990-01-01',
  probation_end_date: '2025-04-01',
  residency_expiry: '2027-01-01',
  health_insurance_expiry: '2027-02-01',
  license_status: 'has_license',
  license_expiry: '2027-03-01',
  bank_account_number: 'SA001234567890',
  qiwa_contract_value: 8500.75,
  email: 'ahmed@example.com',
  salary_type: 'orders',
  base_salary: 0,
};

function column(key: ColKey) {
  const result = ALL_COLUMNS.find((candidate) => candidate.key === key);
  if (!result) throw new Error(`Missing employee column: ${key}`);
  return result;
}

function createTableProps(
  key: ColKey,
  canEdit: boolean,
  overrides: Partial<EmployeeTableContextValue> = {},
): EmployeeTableContextValue {
  return {
    activeCols: [column(key)],
    colFilters: {},
    sortField: null,
    sortDir: null,
    handleSort: vi.fn(),
    paginated: [employee],
    filteredCount: 1,
    loading: false,
    hasNoPaginatedRows: false,
    page: 1,
    setPage: vi.fn(),
    pageSize: 25,
    setPageSize: vi.fn(),
    totalPages: 1,
    saveField: vi.fn().mockResolvedValue(undefined),
    setSelectedEmployee: vi.fn(),
    setEditEmployee: vi.fn(),
    setShowAddModal: vi.fn(),
    setDeleteEmployee: vi.fn(),
    setStatusDateDialog: vi.fn(),
    setStatusDate: vi.fn(),
    permissions: { can_edit: canEdit, can_delete: false },
    uniqueVals: {
      city: ['jeddah'],
      nationality: ['Saudi'],
      sponsorship_status: ['sponsored'],
      license_status: ['has_license'],
      job_title: ['Driver'],
      status: ['active'],
    },
    setColFilter: vi.fn(),
    tableRef: { current: null },
    ...overrides,
  };
}

function renderColumn(key: ColKey, canEdit = true, overrides: Partial<EmployeeTableContextValue> = {}) {
  renderTable(createTableProps(key, canEdit, overrides));
  return within(screen.getByRole('cell'));
}

function renderTable(props: EmployeeTableContextValue) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EmployeeDetailedTable {...props} />
    </QueryClientProvider>,
  );
}

const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

describe('Employee table inline editing allowlist', () => {
  it('shows row skeletons rather than no results or pagination while loading', () => {
    renderTable(createTableProps('name', false, {
      loading: true,
      paginated: [],
      filteredCount: 0,
      hasNoPaginatedRows: true,
    }));

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(document.querySelectorAll('[data-slot="skeleton-row"]')).toHaveLength(6);
    expect(screen.queryByText(i18n.t('noResults'))).not.toBeInTheDocument();
    expect(screen.queryByText('0 results')).not.toBeInTheDocument();
  });

  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    });
    await i18n.changeLanguage('en');
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['name_en', 'city', 'nationality', 'platform_apps', 'sponsorship_status', 'status'] as const)(
    'keeps %s inline editable for users with edit permission',
    (key) => {
      const cell = renderColumn(key, true);
      expect(cell.getByTitle(i18n.t('clickToEdit'))).toBeInTheDocument();
    },
  );

  it.each(['name_en', 'city', 'nationality', 'platform_apps', 'sponsorship_status', 'status'] as const)(
    'does not expose the %s inline editor without edit permission',
    (key) => {
      const cell = renderColumn(key, false);
      expect(cell.queryByTitle(i18n.t('clickToEdit'))).not.toBeInTheDocument();
    },
  );

  it.each([
    'job_title',
    'phone',
    'residency_combined',
    'join_date',
    'birth_date',
    'probation_end_date',
    'health_insurance_expiry',
    'license_status',
    'license_expiry',
    'commercial_record',
    'national_id',
    'email',
    'bank_account_number',
    'qiwa_contract_value',
  ] as const)(
    'keeps sensitive column %s read-only even with edit permission',
    (key) => {
      const cell = renderColumn(key, true);
      expect(cell.queryByTitle(i18n.t('clickToEdit'))).not.toBeInTheDocument();
    },
  );

  it('saves the selected platforms from the employee cell', async () => {
    const saveField = vi.fn(() => Promise.resolve());
    const cell = renderColumn('platform_apps', true, { saveField });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    expect(await screen.findByRole('button', { name: 'Wasla', pressed: true })).toBeDisabled();
    fireEvent.click(await screen.findByRole('button', { name: 'Hunger' }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));
    await waitFor(() => expect(saveField).toHaveBeenCalledWith(employee.id, {
      field: 'platform_apps',
      value: [{ id: 'app-1', name: 'Wasla' }, { id: 'app-2', name: 'Hunger' }],
    }));
  });

  it('allows removing an assignment with employee delete permission', async () => {
    const saveField = vi.fn(() => Promise.resolve());
    const cell = renderColumn('platform_apps', true, {
      permissions: { can_edit: true, can_delete: true },
      saveField,
    });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    fireEvent.click(await screen.findByRole('button', { name: 'Wasla', pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));
    await waitFor(() => expect(saveField).toHaveBeenCalledWith(employee.id, {
      field: 'platform_apps',
      value: [],
    }));
  });

  it.each(['inactive', 'ended'])('saves employee status %s independently of sponsorship', async value => {
    const saveField = vi.fn(() => Promise.resolve());
    const cell = renderColumn('status', true, { saveField });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    fireEvent.click(await screen.findByRole('button', { name: i18n.t(value) }));
    await waitFor(() => expect(saveField).toHaveBeenCalledWith(employee.id, { field: 'status', value }));
  });

  it('saves an ordinary sponsorship change directly', async () => {
    const saveField = vi.fn(() => Promise.resolve());
    const cell = renderColumn('sponsorship_status', true, { saveField });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('notSponsored') }));
    await waitFor(() => expect(saveField).toHaveBeenCalledWith(employee.id, {
      field: 'sponsorship_status', value: 'not_sponsored',
    }));
  });

  it('keeps the platform editor and selection available after a failed save', async () => {
    const saveField = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('Save failed'));
    const cell = renderColumn('platform_apps', true, { saveField });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    fireEvent.click(await screen.findByRole('button', { name: 'Hunger' }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
    expect(screen.getByRole('button', { name: 'Hunger' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));
    await waitFor(() => expect(screen.queryByRole('button', { name: i18n.t('save') })).not.toBeInTheDocument());
    expect(saveField).toHaveBeenCalledTimes(2);
  });

  it.each(['absconded', 'terminated'])('requests the effective date when changing sponsorship to %s', async (status) => {
    const saveField = vi.fn();
    const setStatusDateDialog = vi.fn();
    const cell = renderColumn('sponsorship_status', true, { saveField, setStatusDateDialog });
    fireEvent.click(cell.getByTitle(i18n.t('clickToEdit')));
    fireEvent.click(await screen.findByRole('button', { name: i18n.t(status) }));
    await waitFor(() => expect(setStatusDateDialog).toHaveBeenCalledWith({
      emp: employee, newStatus: status, label: i18n.t(status),
    }));
    expect(saveField).not.toHaveBeenCalled();
  });

  it('displays existing employee contact values with the required formatting', () => {
    const cell = renderColumn('email');
    expect(cell.getByRole('link')).toHaveTextContent('AHMED@EXAMPLE.COM');
  });

  it('keeps Actions → Edit wired to the existing full employee edit flow', async () => {
    const setEditEmployee = vi.fn();
    const setShowAddModal = vi.fn();
    const cell = renderColumn('actions', true, { setEditEmployee, setShowAddModal });

    press(cell.getByRole('button', { name: 'Actions for أحمد علي' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: i18n.t('editData') }));

    await waitFor(() => {
      expect(setEditEmployee).toHaveBeenCalledWith(employee);
      expect(setShowAddModal).toHaveBeenCalledWith(true);
    });
  });

  it('does not expose Actions → Edit without edit permission', async () => {
    const cell = renderColumn('actions', false);

    press(cell.getByRole('button', { name: 'Actions for أحمد علي' }));

    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: i18n.t('editData') })).not.toBeInTheDocument();
  });

  it('keeps the column filter beside its label instead of pinned over the cell edge', () => {
    renderTable(createTableProps('job_title', true));
    const header = within(screen.getByRole('columnheader'));
    const label = i18n.t('jobTitle');

    const sort = header.getByTitle(i18n.t('sortBy', { label }));
    const filterSlot = header.getByRole('button', { name: i18n.t('filterBy', { label }) }).parentElement;

    expect(filterSlot).not.toHaveClass('absolute');
    expect(filterSlot?.parentElement).toBe(sort.parentElement);
  });
});
