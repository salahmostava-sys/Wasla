import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SendUnpaidViolationsDialog, buildRiderUnpaidMessage } from './SendUnpaidViolationsDialog';
import type { ViolationRecord } from '@modules/violations/types/violation.types';

vi.mock('@services/telegramService', () => ({
  sendTelegramBroadcast: vi.fn(),
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockViolations: ViolationRecord[] = [
  {
    id: 'viol-1',
    employee_id: 'emp-101',
    employee_name: 'أحمد علي',
    national_id: '10001',
    violation_details: 'تجاوز السرعة',
    violation_number: 'V-101',
    violation_time: '14:30',
    incident_date: '2026-03-01',
    amount: 300,
    apply_month: '2026-03',
    status: 'approved',
    payment_status: 'unpaid',
    payroll_note: 'ملاحظة سرعة فائقة',
    linked_advance_id: null,
  },
];

describe('SendUnpaidViolationsDialog', () => {
  it('formats message text correctly with notes', () => {
    const text = buildRiderUnpaidMessage('أحمد علي', mockViolations);
    expect(text).toContain('تنبيه مخالفات مرورية غير مسددة');
    expect(text).toContain('أحمد علي');
    expect(text).toContain('300 ر.س');
    expect(text).toContain('ملاحظة سرعة فائقة');
  });

  it('renders dialog content when open', async () => {
    render(
      <SendUnpaidViolationsDialog
        open={true}
        onOpenChange={vi.fn()}
        violations={mockViolations}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('إرسال إشعارات المخالفات غير المسددة للمناديب')).toBeInTheDocument();
      expect(screen.getByText('أحمد علي')).toBeInTheDocument();
    });
  });
});
