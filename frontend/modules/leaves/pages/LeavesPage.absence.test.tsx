import { fireEvent, render, screen, within } from '@testing-library/react';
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
    activeRiders: 38 as number | null,
    today: '2026-12-08',
    loading: false,
    error: null,
    refetch: () => Promise.resolve(),
  },
}));

vi.mock('@modules/leaves/hooks/useLeaveAbsence', () => ({
  useLeaveAbsence: () => absence.value,
  useInvalidateAbsence: () => () => Promise.resolve(),
}));
vi.mock('@services/leaveService', () => ({ leaveService: { getLeaveTypes: () => Promise.resolve([]) } }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, authReady: true, userId: 'u1', authLoading: false }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@modules/leaves/hooks/useLeaveBalances', () => ({
  useLeaveBalances: () => ({
    balances: [], totals: { settled: 12, pending: 3, available: 9 }, policy: null,
    loading: false, error: null, search: '', setSearch: vi.fn(),
    permissions: { can_view: true, can_edit: true, can_approve: true },
    refetch: () => Promise.resolve([]),
  }),
}));
vi.mock('@modules/leaves/components/LeaveRequestDialog', () => ({ LeaveRequestDialog: () => null }));
vi.mock('@modules/leaves/components/LeaveBalanceTable', () => ({ LeaveBalanceTable: () => null }));
vi.mock('@modules/leaves/components/LeaveLedgerDrawer', () => ({ LeaveLedgerDrawer: () => null }));
vi.mock('@modules/leaves/components/OpeningBalanceImport', () => ({ OpeningBalanceImport: () => null }));
vi.mock('@modules/leaves/components/LeaveRequestsTable', () => ({ LeaveRequestsTable: () => null }));
vi.mock('@modules/leaves/components/LeaveSettlementDialog', () => ({ LeaveSettlementDialog: () => null }));

const renderPage = (path = '/leaves') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}><LeavesPage /></MemoryRouter>
    </QueryClientProvider>,
  );

describe('LeavesPage — absence & travel', () => {
  beforeEach(() => {
    absence.value = {
      ...absence.value,
      requests: [],
      summary: { awayNow: 0, late: 0, returningSoon: 0, travellingAbroad: 0 },
      followUps: [],
      hintsByRequest: new Map(),
    };
  });

  it('opens on the absence tab under the new title', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'الإجازات والسفر' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'الغياب والسفر' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('من 38 مندوباً')).toBeInTheDocument();
  });

  it('shows the empty follow-up message', () => {
    renderPage();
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
    renderPage();

    const followUps = screen.getByRole('region', { name: 'يحتاج متابعتك' });
    expect(within(followUps).getByText('متأخر 3 أيام')).toBeInTheDocument();
    expect(within(followUps).getByText('الحضور سجّله حاضراً يوم 2026-12-06 — أكّد المباشرة')).toBeInTheDocument();

    fireEvent.click(within(followUps).getByRole('button', { name: 'سجّل المباشرة' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('محمد أحمد');
  });

  it('keeps the balances tab reachable by URL with its balance cards', () => {
    renderPage('/leaves?tab=balances');
    expect(screen.getByRole('tab', { name: 'الأرصدة' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('إجمالي الرصيد المستقر')).toBeInTheDocument();
  });
});
