import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { LeaveBalanceTable } from './LeaveBalanceTable';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

const mockBalances: LeaveBalance[] = [
  {
    employee_id: 'emp-1',
    employee_name: 'أحمد محمود',
    opening_days: 0,
    accrued_days: 26.25,
    carryover_days: 0,
    adjustment_days: 0,
    used_days: 0,
    encashed_days: 0,
    settled_days: 26.25,
    pending_days: 0,
    available_days: 26.25,
    join_date: '2025-06-01', // ~ 1 year and 3 months ago
    last_ticket_date: null,
  },
  {
    employee_id: 'emp-2',
    employee_name: 'سعيد العلي (صُفّي رصيده)',
    opening_days: 0,
    accrued_days: 21,
    carryover_days: 0,
    adjustment_days: 0,
    used_days: 0,
    encashed_days: 21,
    settled_days: 0,
    pending_days: 0,
    available_days: 0, // Exhausted
    join_date: '2024-01-01',
    last_leave_end_date: '2026-07-15',
    last_ticket_date: '2026-07-15', // Issued recently
  },
  {
    employee_id: 'emp-3',
    employee_name: 'خالد عثمان (جديد)',
    opening_days: 0,
    accrued_days: 7,
    carryover_days: 0,
    adjustment_days: 0,
    used_days: 0,
    encashed_days: 0,
    settled_days: 7,
    pending_days: 0,
    available_days: 7,
    join_date: '2026-05-15', // ~ 4 months (probation/under 1 year)
    last_ticket_date: null,
  },
  {
    employee_id: 'emp-4',
    employee_name: 'محمد سالم (منتهي الخدمة)',
    opening_days: 8,
    accrued_days: 0,
    carryover_days: 0,
    adjustment_days: 0,
    used_days: 0,
    encashed_days: 0,
    settled_days: 8,
    pending_days: 0,
    available_days: 8,
    join_date: '2023-01-01',
    last_ticket_date: null,
    is_terminated: true,
    employee_status: 'ended',
  },
];

describe('LeaveBalanceTable', () => {
  it('renders employee tenure, Saudi Labor Law Article 109 entitlement, flight ticket badges, and balance bridge columns', () => {
    const handleOpenLedger = vi.fn();

    render(
      <LeaveBalanceTable
        balances={mockBalances}
        loading={false}
        hasError={false}
        onRetry={() => {}}
        onOpenLedger={handleOpenLedger}
        asOfIso="2026-09-01"
        policy={{
          days_before_threshold: 21,
          days_after_threshold: 30,
          seniority_threshold_years: 5,
          max_carryover_days: null,
          carryover_expiry_months: 12,
          count_weekly_rest: true,
          extend_on_holiday: true,
          flight_ticket_cycle_years: 1,
        }}
      />
    );

    // 1. Employee names and join dates
    expect(screen.getByText('أحمد محمود')).toBeInTheDocument();
    expect(screen.getByText(/2025-06-01/)).toBeInTheDocument();

    // 2. Tenure & Article 109
    expect(screen.getByText(/سنة واحدة و 3 أشهر/)).toBeInTheDocument();
    expect(screen.getAllByText(/المادة 109: 21 يوم\/سنة/).length).toBeGreaterThanOrEqual(1);

    // 3. Eligibility Verdict
    expect(screen.getByText('تمت تصفية الرصيد نقداً')).toBeInTheDocument();
    expect(screen.getByText('منتهي الخدمة (بانتظار التصفية)')).toBeInTheDocument();
    expect(screen.getByText(/آخر إجازة: 2026-07-15/)).toBeInTheDocument();

    // 4. Flight Tickets
    expect(screen.getAllByText('مستحق لتذكرة سفر').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('صُرفت مؤخراً')).toBeInTheDocument();

    // 5. Balance Bridge Columns
    expect(screen.getByText('افتتاحي')).toBeInTheDocument();
    expect(screen.getByText('مستحق')).toBeInTheDocument();
    expect(screen.getByText('مرحّل')).toBeInTheDocument();
    expect(screen.getByText('مستخدم')).toBeInTheDocument();
    expect(screen.getByText('محجوز')).toBeInTheDocument();
    expect(screen.getByText('المتاح للطلب')).toBeInTheDocument();
  });
});
