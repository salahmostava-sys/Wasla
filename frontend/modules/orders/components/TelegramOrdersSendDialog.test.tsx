import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import type { RiderDailyPreviewResult } from '@services/telegramService';
import { previousBusinessDate, TelegramOrdersSendDialog } from './TelegramOrdersSendDialog';

const employees = [
  { id: 'employee-1', name: 'أحمد علي' },
  { id: 'employee-2', name: 'محمد حسن' },
];

const previewResult = (overrides: Partial<RiderDailyPreviewResult> = {}): RiderDailyPreviewResult => ({
  date: '2026-07-31',
  requested: 1,
  unknown: 0,
  ready: 1,
  already_sent: 0,
  zero_orders: 0,
  can_send: true,
  configuration_issue: null,
  rows: [{
    employee_id: 'employee-1',
    employee_name: 'أحمد علي',
    daily_orders: 18,
    month_total: 410,
    target_orders: 500,
    remaining_orders: 90,
    status: 'ready',
  }],
  ...overrides,
});

const renderDialog = (props: Partial<React.ComponentProps<typeof TelegramOrdersSendDialog>> = {}) => {
  const onPreview = props.onPreview ?? vi.fn().mockResolvedValue(previewResult());
  const onSend = props.onSend ?? vi.fn().mockResolvedValue({
    date: '2026-07-31',
    requested: 1,
    unknown: 0,
    sent: 1,
    already_sent: 0,
    failed: 0,
    failure_reason: null,
    unformatted: 0,
    skipped: {},
  });

  render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <TelegramOrdersSendDialog
            open
            employees={employees}
            filteredEmployees={[employees[0]]}
            onCancel={vi.fn()}
            onPreview={onPreview}
            onSend={onSend}
            {...props}
          />
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );

  return { onPreview, onSend };
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 7, 1, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('TelegramOrdersSendDialog recipient and date selection', () => {
  it('uses Riyadh when yesterday crosses a UTC day boundary', () => {
    expect(previousBusinessDate(new Date('2026-07-31T22:30:00Z'))).toBe('2026-07-31');
  });

  it.each([
    ['نتائج الفلتر الحالية', null, ['employee-1']],
    ['جميع مناديب الشهر', 'جميع مناديب الشهر', ['employee-1', 'employee-2']],
  ])('previews %s for yesterday by default', async (_scenario, optionName, expectedIds) => {
    const { onPreview } = renderDialog();
    if (optionName) fireEvent.click(screen.getByRole('radio', { name: new RegExp(optionName) }));

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`معاينة ${expectedIds.length} مستلم`) }));

    await waitFor(() => {
      expect(onPreview).toHaveBeenCalledWith({
        employeeIds: expectedIds,
        notificationDate: '2026-07-31',
      });
    });
  });

  it('sends only the manually checked riders after preview', async () => {
    const onPreview = vi.fn().mockResolvedValue(previewResult({
      rows: [{ ...previewResult().rows[0], employee_id: 'employee-2', employee_name: 'محمد حسن' }],
    }));
    const onSend = vi.fn().mockResolvedValue({
      date: '2026-07-31', requested: 1, unknown: 0, sent: 1, already_sent: 0,
      failed: 0, failure_reason: null, unformatted: 0, skipped: {},
    });
    renderDialog({ onPreview, onSend });

    fireEvent.click(screen.getByRole('radio', { name: /اختيار يدوي/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'محمد حسن' }));
    fireEvent.click(screen.getByRole('button', { name: /معاينة 1 مستلم/ }));
    await screen.findByText('معاينة يوم 2026-07-31');
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الإرسال/ }));

    await waitFor(() => {
      expect(onSend).toHaveBeenCalledWith({
        employeeIds: ['employee-2'],
        notificationDate: '2026-07-31',
      });
    });
  });
});

describe('TelegramOrdersSendDialog safety preview', () => {
  it('warns before sending a zero-order day', async () => {
    renderDialog({
      onPreview: vi.fn().mockResolvedValue(previewResult({
        zero_orders: 1,
        rows: [{ ...previewResult().rows[0], daily_orders: 0 }],
      })),
    });

    fireEvent.click(screen.getByRole('button', { name: /معاينة 1 مستلم/ }));

    expect(await screen.findByText('راجع الحالات ذات الصفر')).toBeInTheDocument();
    expect(screen.getByText(/طلبات يوم 2026-07-31 تساوي صفر/)).toBeInTheDocument();
  });

  it('blocks confirmation when Telegram is disabled globally', async () => {
    renderDialog({
      onPreview: vi.fn().mockResolvedValue(previewResult({
        can_send: false,
        configuration_issue: 'notifications_disabled',
      })),
    });

    fireEvent.click(screen.getByRole('button', { name: /معاينة 1 مستلم/ }));

    expect(await screen.findByText('إشعارات تيليجرام موقوفة من الإعدادات.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /تأكيد الإرسال/ })).toBeDisabled();
  });
});
