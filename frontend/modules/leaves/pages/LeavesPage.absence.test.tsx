import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbsenceRequest, FollowUpItem } from '@shared/lib/leaveAbsence';
import LeavesPage from './LeavesPage';

const late: AbsenceRequest = {
  id: 'r1',
  employee_id: 'e1',
  employee_name: 'محمد أحمد',
  status: 'approved',
  start_date: '2026-11-20',
  end_date: '2026-12-04',
  returned_on: null,
  is_travel: false,
  exit_reentry_visa_expiry: null,
};

const absence = vi.hoisted(() => ({
  value: {
    requests: [] as AbsenceRequest[],
    summary: { awayNow: 0, late: 0, returningSoon: 0, travellingAbroad: 0 },
    followUps: [] as FollowUpItem[],
    hintsByRequest: new Map<string, string>(),
    today: '2026-12-08',
    loading: false,
    error: null,
    refetch: () => Promise.resolve(),
  },
}));

const page = vi.hoisted(() => ({
  search: '',
  invalidateAbsence: vi.fn(() => Promise.resolve()),
  onRequestsChanged: undefined as undefined | (() => void),
  onApproved: undefined as undefined | ((row: Record<string, unknown>) => void),
}));

vi.mock('@modules/leaves/hooks/useLeaveAbsence', () => ({
  useLeaveAbsence: () => absence.value,
  useInvalidateAbsence: () => page.invalidateAbsence,
}));
vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => ({ selectedMonth: '2026-12' }) }));
vi.mock('@services/attendanceService', () => ({ default: { getAttendanceStatusRange: () => Promise.resolve([{ status: 'leave' }]) } }));
vi.mock('@services/leaveService', () => ({ leaveService: { getRequests: () => Promise.resolve([{ created_at: "2026-11-30T22:00:00Z" }]), getLeaveTypes: () => Promise.resolve([]) } }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, authReady: true, userId: 'u1', authLoading: false }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_view: true } }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@modules/leaves/hooks/useLeaveBalances', () => ({
  useLeaveBalances: () => ({
    balances: [], lowBalanceCount: 4, policy: null,
    loading: false, error: null, search: page.search, setSearch: vi.fn(),
    permissions: { can_view: true, can_edit: true, can_approve: true },
    refetch: () => Promise.resolve([]),
  }),
}));
vi.mock('@modules/leaves/components/LeaveRequestDialog', () => ({ LeaveRequestDialog: () => null }));
vi.mock('@modules/leaves/components/LeaveBalanceTable', () => ({ LeaveBalanceTable: () => null }));
vi.mock('@modules/leaves/components/LeaveLedgerDrawer', () => ({ LeaveLedgerDrawer: () => null }));
vi.mock('@modules/leaves/components/OpeningBalanceImport', () => ({ OpeningBalanceImport: () => null }));
vi.mock('@modules/leaves/components/LeaveRequestsTable', () => ({
  LeaveRequestsTable: ({ onChanged, onApproved }: { onChanged: () => void; onApproved: (row: Record<string, unknown>) => void }) => {
    page.onRequestsChanged = onChanged;
    page.onApproved = onApproved;
    return null;
  },
}));
vi.mock('@modules/leaves/components/LeaveSettlementDialog', () => ({ LeaveSettlementDialog: () => null }));

const renderPage = (path = '/leaves') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}><LeavesPage /></MemoryRouter>
    </QueryClientProvider>,
  );

describe('LeavesPage — absence & travel', () => {
  beforeEach(() => {
    page.search = '';
    page.invalidateAbsence.mockClear();
    absence.value = {
      ...absence.value,
      requests: [],
      summary: { awayNow: 0, late: 0, returningSoon: 0, travellingAbroad: 0 },
      followUps: [],
      hintsByRequest: new Map(),
    };
  });

  it('opens on the balances tab with the three overview metrics', async () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'الإجازات — ديسمبر 2026' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'الأرصدة' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findAllByText('1', { selector: 'dd' })).toHaveLength(2);
    expect(screen.getByText('4', { selector: 'dd' })).toBeInTheDocument();
  });

  it('shows the empty follow-up message', () => {
    renderPage('/leaves?tab=absence');
    expect(screen.getByText('لا أحد يعود أو يغادر خلال أسبوع.')).toBeInTheDocument();
  });

  it('lists a late rider with the attendance hint and opens the record dialog', () => {
    absence.value = {
      ...absence.value,
      requests: [late],
      summary: { awayNow: 1, late: 1, returningSoon: 0, travellingAbroad: 0 },
      followUps: [{ request: late, kind: 'late', days: 3 }],
      hintsByRequest: new Map([['r1', '2026-12-06']]),
    };
    renderPage('/leaves?tab=absence');

    const followUps = screen.getByRole('region', { name: 'يحتاج متابعتك' });
    expect(within(followUps).getByText('متأخر 3 أيام')).toBeInTheDocument();
    expect(within(followUps).getByText('الحضور سجّله حاضراً يوم 2026-12-06 — أكّد المباشرة')).toBeInTheDocument();

    fireEvent.click(within(followUps).getByRole('button', { name: 'سجّل المباشرة' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('محمد أحمد');
  });

  it('offers to record an early return for a rider coming back soon', () => {
    const onLeave: AbsenceRequest = { ...late, end_date: '2026-12-10' };
    absence.value = { ...absence.value, requests: [onLeave], followUps: [{ request: onLeave, kind: 'returning_soon', days: 3 }] };
    renderPage('/leaves?tab=absence');
    const followUps = screen.getByRole('region', { name: 'يحتاج متابعتك' });
    expect(within(followUps).getByRole('button', { name: 'سجّل المباشرة' })).toBeInTheDocument();
  });

  it('filters the absence register by the header search', () => {
    const other: AbsenceRequest = { ...late, id: 'r2', employee_id: 'e2', employee_name: 'خالد سالم' };
    absence.value = { ...absence.value, requests: [late, other] };
    page.search = 'محمد';
    renderPage('/leaves?tab=absence');
    const register = screen.getByRole('table', { name: 'السجل' });
    expect(within(register).getByText('محمد أحمد')).toBeInTheDocument();
    expect(within(register).queryByText('خالد سالم')).not.toBeInTheDocument();
  });

  it('refreshes absence and alerts after a request is approved or cancelled', () => {
    renderPage('/leaves?tab=requests');
    act(() => page.onRequestsChanged?.());
    expect(page.invalidateAbsence).toHaveBeenCalledOnce();
  });

  it('asks for the return right after approving a leave that already ended', () => {
    renderPage('/leaves?tab=requests');
    act(() => page.onApproved?.({
      id: 'r9', employee_id: 'e9', leave_type_id: 't1', status: 'approved',
      start_date: '2026-11-25', end_date: '2026-12-03', employees: { name: 'سالم المريض' },
    }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('سالم المريض');
    expect(dialog).toHaveTextContent('اقترحنا يوم العودة المتوقع 2026-12-04');
  });

  it('does not ask for a return when the approved leave is still running', () => {
    renderPage('/leaves?tab=requests');
    act(() => page.onApproved?.({
      id: 'r9', employee_id: 'e9', leave_type_id: 't1', status: 'approved',
      start_date: '2026-12-01', end_date: '2026-12-08', employees: { name: 'سالم' },
    }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides the rider search on the requests tab, which does not filter by it', () => {
    renderPage('/leaves?tab=requests');
    expect(screen.queryByRole('textbox', { name: 'البحث باسم المندوب' })).not.toBeInTheDocument();
  });
});
