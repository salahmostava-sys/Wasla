import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { SalaryTable } from './SalaryTable';
import type { SalaryTableProps } from './SalaryRowCells';

const probe = vi.hoisted(() => ({ platformCell: vi.fn<(rowId: string) => void>() }));

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getVirtualItems: () => [
      { index: 0, start: 0, end: 40 },
      { index: 1, start: 40, end: 80 },
      { index: 2, start: 80, end: 120 },
    ],
    getTotalSize: () => 120,
  }),
}));

// Render probe: each row renders one PlatformOrderCell, so calls per rowId count row renders.
vi.mock('@modules/salaries/components/SalaryTableCells', async () => {
  const actual = await vi.importActual<typeof import('@modules/salaries/components/SalaryTableCells')>(
    '@modules/salaries/components/SalaryTableCells',
  );
  const Probe = (props: Parameters<typeof actual.PlatformOrderCell>[0]) => {
    probe.platformCell(props.rowId);
    return <actual.PlatformOrderCell {...props} />;
  };
  return { ...actual, PlatformOrderCell: Probe };
});

const makeRow = (id: string): SalaryRow => ({
  id,
  dbId: null,
  dbVersion: null,
  employeeId: `employee-${id}`,
  employeeName: `Employee ${id}`,
  jobTitle: 'Driver',
  nationalId: '1234567890',
  city: 'Riyadh',
  cityKey: null,
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash',
  registeredApps: [],
  platformOrders: {},
  platformSalaries: {},
  platformMetrics: {},
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customDeductions: {},
  customAdditions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'pending',
  preferredLanguage: 'en',
  phone: null,
  workDays: 0,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  engineBaseSalary: 0,
});

const salaryRows = [makeRow('row-1'), makeRow('row-2'), makeRow('row-3')];
const computeRow = () => ({
  totalPlatformSalary: 0,
  totalAdditions: 0,
  totalWithSalary: 0,
  totalDeductions: 0,
  netSalary: 0,
  remaining: 0,
});
const platforms = ['Jahez'];
const platformColors = { Jahez: { header: '#fff', headerText: '#111', cellBg: '#fff', valueColor: '#111', focusBorder: '#111' } };
const noop = vi.fn();
const appCustomColumns = {};
const empPlatformScheme = {};
const pendingRowOperations = {};
const telegramStatus = {};

const tableProps = (editingCell: SalaryTableProps['editingCell']): SalaryTableProps => ({
  loadingData: false,
  rows: salaryRows,
  filtered: salaryRows,
  computeRow,
  platforms,
  platformColors,
  appCustomColumns,
  empPlatformScheme,
  sortField: null,
  sortDir: 'asc',
  handleSort: noop,
  updateRow: noop,
  updatePlatformOrders: noop,
  approveRow: noop,
  unapproveRow: noop,
  pendingRowOperations,
  approveAllPending: false,
  markAsPaid: noop,
  editingCell,
  setEditingCell: noop,
  setPayslipRow: noop,
  telegramDeliveryStatusByEmployee: telegramStatus,
  persistEmployeePaymentMethod: noop,
  employeeFieldSaving: null,
  openEmployeeDetail: noop,
  canApprove: false,
  canPay: false,
  isRTL: false,
});

const rendersOf = (rowId: string) => probe.platformCell.mock.calls.filter(([id]) => id === rowId).length;

describe('SalaryTable — rows re-render only when they change', () => {
  beforeEach(() => vi.clearAllMocks());

  it('re-renders only the row whose cell enters edit mode', () => {
    const { rerender } = render(<SalaryTable {...tableProps(null)} />);
    probe.platformCell.mockClear();

    rerender(<SalaryTable {...tableProps({ rowId: 'row-1', platform: 'Jahez' })} />);

    expect(rendersOf('row-1')).toBe(1);
    expect(rendersOf('row-2')).toBe(0);
    expect(rendersOf('row-3')).toBe(0);
  });

  it('re-renders only the previous and the new row when editing moves between rows', () => {
    const { rerender } = render(<SalaryTable {...tableProps({ rowId: 'row-1', platform: 'Jahez' })} />);
    probe.platformCell.mockClear();

    rerender(<SalaryTable {...tableProps({ rowId: 'row-2', platform: 'Jahez' })} />);

    expect(rendersOf('row-1')).toBe(1);
    expect(rendersOf('row-2')).toBe(1);
    expect(rendersOf('row-3')).toBe(0);
  });
});
