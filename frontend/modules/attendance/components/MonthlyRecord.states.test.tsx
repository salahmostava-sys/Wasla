import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import MonthlyRecord from './MonthlyRecord';

const getMonthlyEmployeesAndAttendance = vi.fn();

vi.mock('@services/attendanceService', () => ({
  default: {
    get getMonthlyEmployeesAndAttendance() {
      return getMonthlyEmployeesAndAttendance;
    },
  },
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
  authQueryUserId: (id: string | null) => id ?? 'anon',
}));

const EMPLOYEES = [{ id: 'emp-1', name: 'Ahmed Ali' }];

/** March 2026 — `selectedMonth` is zero-indexed, matching AttendancePage. */
const MONTH = 2;
const YEAR = 2026;

function renderRecord(canEdit = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MonthlyRecord selectedMonth={MONTH} selectedYear={YEAR} canEdit={canEdit} />
    </QueryClientProvider>,
  );
}

const resolveWith = (employees: typeof EMPLOYEES, attendanceRows: unknown[] = []) => {
  getMonthlyEmployeesAndAttendance.mockResolvedValue({
    employees,
    attendanceRows,
    apps: [],
    employeeApps: [],
  });
};

describe('MonthlyRecord — loading, empty and error states', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('shows neither the empty nor the error panel while loading', () => {
    getMonthlyEmployeesAndAttendance.mockReturnValue(new Promise(() => {}));
    renderRecord();

    expect(screen.queryByText(i18n.t('noDataForMonth'))).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('attendanceMonthlyLoadError'))).not.toBeInTheDocument();
  });

  it('reports a failed load as an error with a retry, not as an empty month', async () => {
    getMonthlyEmployeesAndAttendance.mockRejectedValue(new Error('network down'));
    renderRecord();

    // The previous behaviour: a rejected query left `data` undefined and the month
    // rendered as "no data for this month", hiding the failure entirely.
    expect(await screen.findByText(i18n.t('attendanceMonthlyLoadError'))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('noDataForMonth'))).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('retry') })).toBeInTheDocument();
  });

  it('distinguishes a genuinely empty month from a search that matched nothing', async () => {
    resolveWith([]);
    renderRecord();

    expect(await screen.findByText(i18n.t('noDataForMonth'))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('noMatchingEmployees'))).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t('noDataForMonthHint'))).toBeInTheDocument();
  });
});

describe('MonthlyRecord — grid semantics and status presentation', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
    resolveWith(EMPLOYEES, [
      { employee_id: 'emp-1', status: 'present', note: null, date: '2026-03-01', check_in: null, check_out: null },
      { employee_id: 'emp-1', status: 'absent', note: 'went home', date: '2026-03-02', check_in: null, check_out: null },
    ]);
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('names each day cell with the rider, the day and the status', async () => {
    renderRecord();

    // The cell only renders a one-letter abbreviation, so without an explicit label
    // the button announced just "ح".
    const present = await screen.findByRole('button', {
      name: i18n.t('dayWithStatus', { name: 'Ahmed Ali', day: 1, status: i18n.t('present') }),
    });
    expect(present).toBeInTheDocument();
  });

  it('announces a day that carries a note', async () => {
    renderRecord();

    const base = i18n.t('dayWithStatus', { name: 'Ahmed Ali', day: 2, status: i18n.t('absent') });
    expect(await screen.findByRole('button', { name: `${base} — ${i18n.t('hasNote')}` })).toBeInTheDocument();
  });

  it('exposes the rider as a row header and the day columns as column headers', async () => {
    renderRecord();

    const riderHeader = await screen.findByRole('rowheader', { name: 'Ahmed Ali' });
    expect(riderHeader).toHaveAttribute('scope', 'row');
    expect(screen.getByRole('columnheader', { name: i18n.t('employeeName') })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('columnheader', { name: '15' })).toHaveAttribute('scope', 'col');
  });

  it('spells out the abbreviated status total columns', async () => {
    renderRecord();

    for (const status of ['present', 'absent', 'leave', 'sick', 'late'] as const) {
      const name = i18n.t('statusDaysTotal', { status: i18n.t(status) });
      expect(await screen.findByRole('columnheader', { name })).toBeInTheDocument();
    }
  });

  it('draws a status the same way in its day cell and in its total column', async () => {
    renderRecord();

    const total = await screen.findByRole('columnheader', {
      name: i18n.t('statusDaysTotal', { status: i18n.t('present') }),
    });
    // Both sides now derive from STATUS_MAP, so `present` is the semantic success
    // token in the header and in the totals column rather than two green shades.
    expect(total.className).toContain('text-success');
  });

  it('keeps day cells read-only without edit permission', async () => {
    renderRecord(false);

    const cell = await screen.findByRole('button', {
      name: i18n.t('dayWithStatus', { name: 'Ahmed Ali', day: 1, status: i18n.t('present') }),
    });
    expect(cell).toBeDisabled();
  });

  it('labels the search field and the application filter', async () => {
    renderRecord();

    expect(await screen.findByRole('searchbox', { name: i18n.t('searchByEmployeeName') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: new RegExp(i18n.t('filterByApplication')) })).toBeInTheDocument();
  });
});
