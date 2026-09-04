import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { EmployeeDetailedTable } from './EmployeeTable';
import { ALL_COLUMNS, type ColKey, type Employee } from '../types/employee.types';
import type { EmployeeTableContextValue } from '../context/EmployeeTableContext';

vi.mock('@modules/employees/hooks/useActiveApps', () => ({
  useActiveApps: () => ({ data: [{ id: 'app-1', name: 'Wasla' }] }),
}));

vi.mock('@shared/hooks/useCommercialRecords', () => ({
  useCommercialRecords: () => ({ recordNames: ['CR-1'] }),
}));

vi.mock('@shared/components/ui/DoubleScrollbar', () => ({
  DoubleScrollbar: ({ children }: Readonly<{ children: React.ReactNode }>) => <>{children}</>,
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
    refetchEmployees: vi.fn(),
    ...overrides,
  };
}

function renderColumn(key: ColKey, canEdit = true, overrides: Partial<EmployeeTableContextValue> = {}) {
  render(<EmployeeDetailedTable {...createTableProps(key, canEdit, overrides)} />);
  return within(screen.getByRole('cell'));
}

const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

describe('Employee table inline editing allowlist', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each(['name_en', 'city', 'nationality'] as const)(
    'keeps %s inline editable for users with edit permission',
    (key) => {
      const cell = renderColumn(key, true);
      expect(cell.getByTitle(i18n.t('clickToEdit'))).toBeInTheDocument();
    },
  );

  it.each(['name_en', 'city', 'nationality'] as const)(
    'does not expose the %s inline editor without edit permission',
    (key) => {
      const cell = renderColumn(key, false);
      expect(cell.queryByTitle(i18n.t('clickToEdit'))).not.toBeInTheDocument();
    },
  );

  it.each([
    'job_title',
    'status',
    'sponsorship_status',
    'phone',
    'residency_combined',
    'join_date',
    'birth_date',
    'probation_end_date',
    'health_insurance_expiry',
    'license_status',
    'license_expiry',
    'platform_apps',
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
});
