import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RIDER_TEMPLATE,
  configureTelegramRiderMenu,
  formatRiderMessage,
  getTelegramSettings,
  previewRiderDailyBatch,
  sendTelegramSettingsTest,
  updateTelegramSettings,
} from './telegramService';

const { callServerFunctionMock } = vi.hoisted(() => ({
  callServerFunctionMock: vi.fn(),
}));

vi.mock('@services/serverFunction', () => ({
  callServerFunction: callServerFunctionMock,
}));

describe('telegramService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('formats rider template placeholders', () => {
    const formatted = formatRiderMessage(DEFAULT_RIDER_TEMPLATE, {
      employeeName: 'أحمد علي',
      dateStr: '2026-07-25',
      dailyOrders: 25,
      monthTotal: 480,
      target: 500,
      remaining: 20,
    });

    expect(formatted).toContain('2026-07-25');
    expect(formatted).toContain('25 طلب');
    expect(formatted).toContain('480 طلب');
    expect(formatted).toContain('500 طلب');
    expect(formatted).toContain('20 طلب');
  });

  it('never exposes the stored bot token to the browser', async () => {
    callServerFunctionMock.mockResolvedValue({
      bot_token: 'server-secret-must-be-ignored',
      bot_token_configured: true,
      admin_group_id: '-100123456',
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: true,
    });

    const settings = await getTelegramSettings();

    expect(settings.bot_token).toBe('');
    expect(settings.bot_token_configured).toBe(true);
  });

  it('preserves the configured-token indicator after saving settings', async () => {
    callServerFunctionMock.mockResolvedValue({
      bot_token_configured: true,
      admin_group_id: '-100123456',
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: true,
    });

    const settings = await updateTelegramSettings({
      bot_token: '123456789:replacement-token-value',
      bot_token_configured: false,
      admin_group_id: '-100123456',
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: true,
    });

    expect(settings.bot_token).toBe('');
    expect(settings.bot_token_configured).toBe(true);
  });

  it('routes Telegram delivery through the backend instead of browser fetch', async () => {
    const browserFetch = vi.spyOn(globalThis, 'fetch');
    callServerFunctionMock.mockResolvedValue({ success: true, messageId: 42 });

    const delivery = await sendTelegramSettingsTest('-100123456', 'test');

    expect(delivery).toEqual({ success: true, messageId: 42 });
    expect(browserFetch).not.toHaveBeenCalled();
    browserFetch.mockRestore();
  });

  it('activates the rider menu through the authenticated Telegram backend action', async () => {
    callServerFunctionMock.mockResolvedValue({
      success: true,
      webhook_url: 'https://example.com/api/telegram-webhook',
      commands: ['start', 'menu', 'orders', 'month', 'target'],
    });

    await configureTelegramRiderMenu();

    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'configure_rider_menu',
    });
  });

  it('requests a read-only server preview with recipients and business date only', async () => {
    callServerFunctionMock.mockResolvedValue({ date: '2026-07-25', rows: [] });

    await previewRiderDailyBatch({
      employeeIds: ['employee-1', 'employee-2'],
      notificationDate: '2026-07-25',
    });

    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'rider_daily_preview',
      employee_ids: ['employee-1', 'employee-2'],
      notification_date: '2026-07-25',
    });
  });
});
