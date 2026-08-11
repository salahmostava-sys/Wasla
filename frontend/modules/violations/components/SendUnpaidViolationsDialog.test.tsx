import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SendUnpaidViolationsDialog, buildRiderUnpaidMessage } from './SendUnpaidViolationsDialog';
import type { ViolationRecord } from '@modules/violations/types/violation.types';
import type {
  ViolationNoticeBatchResult,
  ViolationNoticePreviewResult,
} from '@services/telegramService';

type PreviewParams = { employeeIds: string[] };
type SendParams = { employeeIds: string[]; note?: string; force?: boolean };

const previewViolationNotices = vi.fn<(params: PreviewParams) => Promise<ViolationNoticePreviewResult>>();
const sendViolationNotices = vi.fn<(params: SendParams) => Promise<ViolationNoticeBatchResult>>();

vi.mock('@services/telegramService', () => ({
  previewViolationNotices: (params: PreviewParams) => previewViolationNotices(params),
  sendViolationNotices: (params: SendParams) => sendViolationNotices(params),
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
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

const previewResult = (
  overrides: Partial<ViolationNoticePreviewResult> = {},
): ViolationNoticePreviewResult => ({
  date: '2026-08-11',
  requested: 1,
  unknown: 0,
  ready: 1,
  already_sent: 0,
  no_unpaid_violations: 0,
  total_amount: 300,
  can_send: true,
  configuration_issue: null,
  rows: [{
    employee_id: 'emp-101',
    employee_name: 'أحمد علي',
    unpaid_count: 1,
    unpaid_total: 300,
    status: 'ready',
  }],
  ...overrides,
});

const batchResult = (
  overrides: Partial<ViolationNoticeBatchResult> = {},
): ViolationNoticeBatchResult => ({
  date: '2026-08-11',
  requested: 1,
  unknown: 0,
  sent: 1,
  already_sent: 0,
  failed: 0,
  failure_reason: null,
  unformatted: 0,
  skipped: {},
  ...overrides,
});

describe('SendUnpaidViolationsDialog', () => {
  beforeEach(() => {
    previewViolationNotices.mockReset();
    previewViolationNotices.mockResolvedValue(previewResult());
    sendViolationNotices.mockReset();
    sendViolationNotices.mockResolvedValue(batchResult());
  });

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

  it('labels each rider with the eligibility the server reported', async () => {
    previewViolationNotices.mockResolvedValue(previewResult({
      ready: 0,
      rows: [{
        employee_id: 'emp-101',
        employee_name: 'أحمد علي',
        unpaid_count: 1,
        unpaid_total: 300,
        status: 'not_linked',
      }],
    }));

    render(
      <SendUnpaidViolationsDialog open onOpenChange={vi.fn()} violations={mockViolations} />
    );

    expect(await screen.findByText('غير مربوط بحساب تليجرام')).toBeInTheDocument();
    // Nobody is reachable, so nothing is pre-selected and sending stays blocked.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /إرسال الإشعارات عبر تليجرام \(0\)/u })).toBeDisabled();
    });
  });

  it('sends the selected riders and the admin note in one server call', async () => {
    const onOpenChange = vi.fn();
    render(
      <SendUnpaidViolationsDialog open onOpenChange={onOpenChange} violations={mockViolations} />
    );

    const noteField = await screen.findByRole('textbox');
    fireEvent.change(noteField, { target: { value: 'سدد قبل نهاية الشهر' } });
    fireEvent.click(await screen.findByRole('button', { name: /إرسال الإشعارات عبر تليجرام/u }));

    await waitFor(() => {
      expect(sendViolationNotices).toHaveBeenCalledWith({
        employeeIds: ['emp-101'],
        note: 'سدد قبل نهاية الشهر',
      });
    });
    // Closed only because something was actually delivered.
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('warns when the account holds more unpaid fines than the filtered rows show', async () => {
    previewViolationNotices.mockResolvedValue(previewResult({
      total_amount: 900,
      rows: [{
        employee_id: 'emp-101',
        employee_name: 'أحمد علي',
        unpaid_count: 3,
        unpaid_total: 900,
        status: 'ready',
      }],
    }));

    render(
      <SendUnpaidViolationsDialog open onOpenChange={vi.fn()} violations={mockViolations} />
    );

    expect(await screen.findByText(/سيشمل الإشعار 3 مخالفة غير مسددة/u)).toBeInTheDocument();
  });
});
