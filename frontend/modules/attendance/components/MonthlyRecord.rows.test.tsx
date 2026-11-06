import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import MonthlyRecord from './MonthlyRecord';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';

const mocks = vi.hoisted(() => ({
  getMonthlyEmployeesAndAttendance: vi.fn(),
  upsertDailyAttendance: vi.fn(),
  cellRender: vi.fn<(title: string) => void>(),
}));

vi.mock('@services/attendanceService', () => ({
  default: {
    getMonthlyEmployeesAndAttendance: mocks.getMonthlyEmployeesAndAttendance,
    upsertDailyAttendance: mocks.upsertDailyAttendance,
  },
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: false, lang: 'en' }),
}));

// Render probe: every day cell is a Button carrying the employee name in its title,
// so the number of calls per name tells how many times that employee's row rendered.
vi.mock('@shared/components/ui/button', async () => {
  const actual = await vi.importActual<typeof import('@shared/components/ui/button')>('@shared/components/ui/button');
  const Probe = (props: React.ComponentProps<typeof actual.Button>) => {
    if (typeof props.title === 'string') mocks.cellRender(props.title);
    return <actual.Button {...props} />;
  };
  return { ...actual, Button: Probe };
});

const DAYS_IN_MARCH = 31;
const EMPLOYEES = [
  { id: 'emp-1', name: 'Alpha Row' },
  { id: 'emp-2', name: 'Bravo Row' },
  { id: 'emp-3', name: 'Charlie Row' },
];

const rowRenders = (name: string) =>
  mocks.cellRender.mock.calls.filter(([title]) => title.includes(name)).length / DAYS_IN_MARCH;

const renderRecord = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MonthlyRecord selectedMonth={2} selectedYear={2026} canEdit />
    </QueryClientProvider>,
  );
};

describe('MonthlyRecord — memoised rows', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    vi.clearAllMocks();
    mocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: EMPLOYEES,
      attendanceRows: [],
      apps: [],
      employeeApps: [],
    });
    mocks.upsertDailyAttendance.mockResolvedValue(undefined);
  });

  it('does not re-render any row when a cell is opened for editing', async () => {
    renderRecord();
    await screen.findByText('Alpha Row');
    mocks.cellRender.mockClear();

    const [firstCell] = screen.getAllByRole('button', { name: /Alpha Row/ });
    fireEvent.click(firstCell);
    await screen.findByRole('dialog');

    for (const { name } of EMPLOYEES) expect(rowRenders(name)).toBe(0);
  });

  it('re-renders only the edited employee row after a cell is saved', async () => {
    renderRecord();
    await screen.findByText('Alpha Row');

    mocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: EMPLOYEES,
      attendanceRows: [
        { employee_id: 'emp-1', date: '2026-03-01', status: 'present', note: null, check_in: null, check_out: null },
      ],
      apps: [],
      employeeApps: [],
    });

    const [firstCell] = screen.getAllByRole('button', { name: /Alpha Row/ });
    fireEvent.click(firstCell);
    const dialog = await screen.findByRole('dialog');
    mocks.cellRender.mockClear();
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('saveRecord') }));

    await waitFor(() => expect(mocks.upsertDailyAttendance).toHaveBeenCalled());
    await waitFor(() => expect(rowRenders('Alpha Row')).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(rowRenders('Bravo Row')).toBe(0);
    expect(rowRenders('Charlie Row')).toBe(0);
  });

  it('does not re-render surviving rows when the search narrows the list', async () => {
    renderRecord();
    await screen.findByText('Alpha Row');
    mocks.cellRender.mockClear();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Bravo' } });

    await waitFor(() => expect(screen.queryByText('Alpha Row')).not.toBeInTheDocument());
    expect(screen.getByText('Bravo Row')).toBeInTheDocument();
    expect(rowRenders('Bravo Row')).toBe(0);
  });
});

describe('MonthlyRecord — payroll freshness', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    vi.clearAllMocks();
    mocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: EMPLOYEES, attendanceRows: [], apps: [], employeeApps: [],
    });
    mocks.upsertDailyAttendance.mockResolvedValue(undefined);
  });

  it('marks that month payroll stale after a cell is saved', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(
      <QueryClientProvider client={client}>
        <MonthlyRecord selectedMonth={2} selectedYear={2026} canEdit />
      </QueryClientProvider>,
    );
    await screen.findByText('Alpha Row');
    const [firstCell] = screen.getAllByRole('button', { name: /Alpha Row/ });
    fireEvent.click(firstCell);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('saveRecord') }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: salaryQueryKeys.context('user-1', '2026-03') }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: salaryQueryKeys.preview('user-1', '2026-03') });
  });
});

describe('MonthlyRecord — cell save patches the cached month', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    vi.clearAllMocks();
    mocks.getMonthlyEmployeesAndAttendance.mockResolvedValue({
      employees: EMPLOYEES, attendanceRows: [], apps: [], employeeApps: [],
    });
  });

  const saveFirstAlphaCell = async () => {
    await screen.findByText('Alpha Row');
    const [firstCell] = screen.getAllByRole('button', { name: /Alpha Row/ });
    fireEvent.click(firstCell);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('saveRecord') }));
  };

  it('does not refetch the whole month after a successful save', async () => {
    mocks.upsertDailyAttendance.mockResolvedValue(undefined);
    renderRecord();
    await saveFirstAlphaCell();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocks.getMonthlyEmployeesAndAttendance).toHaveBeenCalledTimes(1);
  });

  it('rolls back and re-reads the month when the save fails', async () => {
    mocks.upsertDailyAttendance.mockRejectedValue(new Error('boom'));
    renderRecord();
    await saveFirstAlphaCell();

    await waitFor(() => expect(mocks.getMonthlyEmployeesAndAttendance).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
