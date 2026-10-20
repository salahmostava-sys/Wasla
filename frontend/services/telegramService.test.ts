import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RIDER_TEMPLATE,
  configureTelegramRiderMenu,
  createTelegramActorLink,
  formatRiderMessage,
  getTelegramSettings,
  getSalarySlipPayrollStatus,
  previewRiderDailyBatch,
  resendSalarySlip,
  saveTelegramBotToken,
  sendSalarySlipBatch,
  sendTelegramTestToMe,
  updateTelegramSettings,
  uploadSalarySlip,
  type TelegramSettings,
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

  it('rejects oversized PDFs before making a server request', async () => {
    await expect(uploadSalarySlip({employeeId:'fixture',monthYear:'2026-10',pdfBase64:'A'.repeat(4*1024*1024+1)})).rejects.toThrow(/3 MiB/);
    expect(callServerFunctionMock).not.toHaveBeenCalled();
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
      bot_token_configured: false,
      admin_group_id: '-100123456',
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: true,
    });

    expect(settings.bot_token).toBe('');
    expect(settings.bot_token_configured).toBe(true);
  });

  it('never sends a bot token with update_settings, even when the form holds one', async () => {
    callServerFunctionMock.mockResolvedValue({
      bot_token_configured: true, admin_group_id: '-100123456', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true,
    });

    const formState: TelegramSettings = {
      bot_token: '123456789:replacement-token-value-long-enough',
      bot_token_configured: true,
      admin_group_id: '',
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: false,
    };
    await updateTelegramSettings(formState);

    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'update_settings',
      admin_group_id: null,
      admin_personal_chat_id: undefined,
      rider_message_template: DEFAULT_RIDER_TEMPLATE,
      enabled: false,
    });
    expect(callServerFunctionMock.mock.calls[0]?.[1]).not.toHaveProperty('bot_token');
  });

  it('stores a bot token only through the write-only save_bot_token action', async () => {
    callServerFunctionMock.mockResolvedValue({ roles: [] });

    await saveTelegramBotToken('rider', '123456789:replacement-token-value-long-enough');

    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'save_bot_token', role: 'rider', bot_token: '123456789:replacement-token-value-long-enough',
    });
  });

  it('creates an actor link code for the given account with its roles and domains', async () => {
    callServerFunctionMock.mockResolvedValue({ code: 'ABCDEF1234', expires_at: '2026-08-21T12:10:00.000Z' });

    await createTelegramActorLink({ userId: 'self-user', roles: ['executive'], executiveDomains: ['executive.summary'] });

    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'actor_link_create', user_id: 'self-user', roles: ['executive'], executive_domains: ['executive.summary'],
    });
  });

  it('routes Telegram delivery through the backend instead of browser fetch', async () => {
    const browserFetch = vi.spyOn(globalThis, 'fetch');
    callServerFunctionMock.mockResolvedValue({ success: true, messageId: 42 });

    const delivery = await sendTelegramTestToMe('generic', 'en');

    expect(delivery).toEqual({ success: true, messageId: 42 });
    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'send_test_to_me', message_type: 'generic', locale: 'en',
    });
    expect(callServerFunctionMock.mock.calls[0]?.[1]).not.toHaveProperty('chat_id');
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

  it('loads Payroll salary-slip row status without a client-supplied Telegram target', async () => {
    callServerFunctionMock.mockResolvedValue({ month_year: '2026-07', rows: [] });
    await getSalarySlipPayrollStatus({ monthYear: '2026-07' });
    expect(callServerFunctionMock).toHaveBeenCalledWith('telegram', {
      action: 'salary_slip_payroll_status', month_year: '2026-07',
    });
    expect(callServerFunctionMock.mock.calls[0]?.[1]).not.toHaveProperty('chat_id');
  });

  it('keeps bulk send duplicate-safe and exposes resend as a separate action', async () => {
    callServerFunctionMock.mockResolvedValue({ month_year: '2026-07', requested: 1, sent: 0, already_sent: 1, failed: 0, skipped: 0, results: [] });
    await sendSalarySlipBatch({ monthYear: '2026-07', employeeIds: ['employee-1'] });
    expect(callServerFunctionMock).toHaveBeenLastCalledWith('telegram', {
      action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['employee-1'],
    });
    expect(callServerFunctionMock.mock.calls.at(-1)?.[1]).not.toHaveProperty('force');
    expect(callServerFunctionMock.mock.calls.at(-1)?.[1]).not.toHaveProperty('chat_id');

    await resendSalarySlip({ monthYear: '2026-07', employeeId: 'employee-1' });
    expect(callServerFunctionMock).toHaveBeenLastCalledWith('telegram', {
      action: 'salary_slip_resend', month_year: '2026-07', employee_id: 'employee-1',
    });
  });
});
