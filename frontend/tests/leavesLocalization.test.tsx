import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { LeaveBalanceTable } from '@modules/leaves/components/LeaveBalanceTable';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

const balance: LeaveBalance = {
  employee_id: 'employee-original-id',
  employee_name: 'Sam Rider',
  opening_days: 10,
  accrued_days: 12.25,
  carryover_days: 3,
  adjustment_days: 0,
  used_days: 2,
  encashed_days: 0,
  settled_days: 23.25,
  pending_days: 1,
  available_days: 22.25,
  join_date: '2020-06-01',
  last_leave_end_date: '2026-03-15',
  last_ticket_date: '2026-03-15',
  is_terminated: true,
};

const props = {
  balances: [balance], loading: false, hasError: false,
  onRetry: vi.fn(), onOpenLedger: vi.fn(), onSettle: vi.fn(),
  asOfIso: '2026-09-01',
};

// Regression: leave balances stayed Arabic after selecting English on 2026-10-10.
describe('leave balances follow the selected application language', () => {
  beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });
  afterEach(async () => { await i18n.changeLanguage('ar'); });

  it('shows English headers and translates employee tenure, leave and flight statuses', () => {
    render(<LeaveBalanceTable {...props} />);

    expect(screen.getByRole('columnheader', { name: 'Representative' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Available to request' })).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Sam Rider/ });
    expect(row).toHaveTextContent('22.25');
    expect(row).toHaveTextContent('2026-03-15');
    expect(row).toHaveTextContent(/30/);
    expect(row.textContent).not.toMatch(/[\u0600-\u06ff]/u);
  });

  it('keeps English throughout missing-date, future-date, zero-balance and first-year rows', () => {
    const variants: LeaveBalance[] = [
      { ...balance, employee_id: 'missing', employee_name: 'Missing Date', join_date: null, last_ticket_date: null },
      { ...balance, employee_id: 'future', employee_name: 'Future Date', join_date: '2027-01-01', last_ticket_date: null },
      { ...balance, employee_id: 'encashed', employee_name: 'Cashed Balance', available_days: 0, encashed_days: 23.25 },
      { ...balance, employee_id: 'used', employee_name: 'Used Balance', available_days: 0 },
      { ...balance, employee_id: 'unposted', employee_name: 'Unposted Balance', available_days: 0, used_days: 0 },
      { ...balance, employee_id: 'new-zero', employee_name: 'New Zero', available_days: 0, used_days: 0, join_date: '2026-08-01', last_ticket_date: null },
      { ...balance, employee_id: 'new-credit', employee_name: 'New Credit', join_date: '2026-08-01', last_ticket_date: null },
      { ...balance, employee_id: 'ticket', employee_name: 'Ticket Due', last_ticket_date: null },
    ];
    render(<LeaveBalanceTable {...props} balances={variants} />);

    for (const employee of variants) {
      const row = screen.getByRole('row', { name: new RegExp(employee.employee_name) });
      expect(row.textContent, employee.employee_name).not.toMatch(/[\u0600-\u06ff]/u);
    }
  });

  it('switches an already mounted Arabic table to English while preserving row actions and balances', async () => {
    await i18n.changeLanguage('ar');
    render(<LeaveBalanceTable {...props} />);
    expect(screen.getByRole('columnheader', { name: 'المندوب' })).toBeInTheDocument();
    expect(screen.getByText('منتهي الخدمة (بانتظار التصفية)')).toBeInTheDocument();

    await act(async () => { await i18n.changeLanguage('en'); });

    const row = screen.getByRole('row', { name: /Sam Rider/ });
    expect(screen.getByRole('columnheader', { name: 'Representative' })).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Ledger' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Settle' }));
    expect(props.onOpenLedger).toHaveBeenCalledExactlyOnceWith(balance);
    expect(props.onSettle).toHaveBeenCalledExactlyOnceWith(balance);
    expect(row).toHaveTextContent('22.25');
  });

  it.each([
    ['en', 'No balances — run monthly accrual or enter opening balances'],
    ['ar', 'لا توجد أرصدة — شغّل الاستحقاق الشهري أو أدخل الأرصدة الافتتاحية'],
  ] as const)('shows the %s empty-state guidance', async (language, message) => {
    await i18n.changeLanguage(language);
    render(<LeaveBalanceTable {...props} balances={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent(message);
  });

  it('explains the loading failure in English and keeps retry available', () => {
    render(<LeaveBalanceTable {...props} balances={[]} hasError />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Unable to load leave balances');
    expect(alert.textContent).not.toMatch(/[\u0600-\u06ff]/u);
    fireEvent.click(within(alert).getByRole('button', { name: /retry/i }));
    expect(props.onRetry).toHaveBeenCalledOnce();
  });
});
