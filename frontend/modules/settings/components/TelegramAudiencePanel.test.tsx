import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import type { TelegramAudienceResult } from '@services/telegramService';
import TelegramAudiencePanel from './TelegramAudiencePanel';

const { getTelegramAudienceMock, sendTelegramBroadcastMock, toastMock } = vi.hoisted(() => ({
  getTelegramAudienceMock: vi.fn(),
  sendTelegramBroadcastMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@services/telegramService')>();
  return {
    ...original,
    getTelegramAudience: getTelegramAudienceMock,
    sendTelegramBroadcast: sendTelegramBroadcastMock,
  };
});

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

const audience: TelegramAudienceResult = {
  linked: 2,
  eligible: 2,
  used: 1,
  used_last_30_days: 1,
  rows: [
    {
      employee_id: '11111111-1111-4111-8111-111111111111',
      employee_name: 'أحمد علي',
      employee_status: 'active',
      telegram_username: 'ahmed_rider',
      notifications_enabled: true,
      first_used_at: '2026-07-01T08:00:00.000Z',
      last_used_at: '2026-07-31T08:00:00.000Z',
      usage_count: 12,
      last_action: 'orders',
      eligible: true,
    },
    {
      employee_id: '22222222-2222-4222-8222-222222222222',
      employee_name: 'محمد حسن',
      employee_status: 'active',
      telegram_username: null,
      notifications_enabled: true,
      first_used_at: null,
      last_used_at: null,
      usage_count: 0,
      last_action: null,
      eligible: true,
    },
  ],
};

function renderPanel() {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <TelegramAudiencePanel canEdit canSend />
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('TelegramAudiencePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTelegramAudienceMock.mockResolvedValue(audience);
    sendTelegramBroadcastMock.mockResolvedValue({
      requested: 1,
      sent: 1,
      failed: 0,
      unformatted: 0,
      skipped: { unknown: 0, not_linked: 0, notifications_disabled: 0, inactive: 0 },
      failures: [],
    });
  });

  it('shows who linked and who actually used the bot', async () => {
    renderPanel();

    expect(await screen.findByText('أحمد علي')).toBeInTheDocument();
    expect(screen.getByText('استعلام عن الطلبات')).toBeInTheDocument();
    expect(screen.getByText('@ahmed_rider')).toBeInTheDocument();
    expect(screen.getByText('استخدموا البوت')).toBeInTheDocument();
    expect(screen.getByText('نشطوا خلال 30 يومًا')).toBeInTheDocument();
    expect(screen.getByText('لم يستخدم البوت بعد')).toBeInTheDocument();
  });

  it('sends a personalized broadcast only to the manually selected employees', async () => {
    renderPanel();
    await screen.findByText('محمد حسن');

    fireEvent.click(screen.getByRole('checkbox', { name: 'اختيار محمد حسن' }));
    fireEvent.click(screen.getByRole('button', { name: 'المحددون (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'مراجعة الإرسال إلى 1' }));
    fireEvent.click(await screen.findByRole('button', { name: /تأكيد الإرسال/ }));

    await waitFor(() => {
      expect(sendTelegramBroadcastMock).toHaveBeenCalledWith({
        text: 'مرحبًا {EMPLOYEE_NAME}،',
        employeeIds: ['22222222-2222-4222-8222-222222222222'],
      });
    });
  });
});
