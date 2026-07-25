import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  formatRiderMessage,
  DEFAULT_RIDER_TEMPLATE,
  sendTelegramMessage,
  getTelegramSettings,
} from './telegramService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        limit: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'test-id',
              bot_token: '123456:ABC-DEF',
              admin_group_id: -100123456,
              rider_message_template: DEFAULT_RIDER_TEMPLATE,
              enabled: true,
            },
            error: null,
          }),
        })),
      })),
    })),
  },
}));

describe('telegramService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('formatRiderMessage', () => {
    it('replaces all placeholders correctly', () => {
      const template = 'مرحباً {EMPLOYEE_NAME}! طلباتك في {DATE} هي {DAILY_ORDERS}. التوتال: {MONTH_TOTAL}/{TARGET} المتبقي: {REMAINING}';
      const formatted = formatRiderMessage(template, {
        employeeName: 'أحمد علي',
        dateStr: '2026-07-25',
        dailyOrders: 25,
        monthTotal: 480,
        target: 500,
        remaining: 20,
      });

      expect(formatted).toContain('أحمد علي');
      expect(formatted).toContain('2026-07-25');
      expect(formatted).toContain('25');
      expect(formatted).toContain('480');
      expect(formatted).toContain('500');
      expect(formatted).toContain('20');
    });

    it('works with DEFAULT_RIDER_TEMPLATE', () => {
      const formatted = formatRiderMessage(DEFAULT_RIDER_TEMPLATE, {
        employeeName: 'مزمل',
        dateStr: '2026-07-25',
        dailyOrders: 30,
        monthTotal: 500,
        target: 500,
        remaining: 0,
      });

      expect(formatted).toContain('30 طلب');
      expect(formatted).toContain('500 طلب');
    });
  });

  describe('getTelegramSettings', () => {
    it('fetches settings from supabase', async () => {
      const settings = await getTelegramSettings();
      expect(settings.bot_token).toBe('123456:ABC-DEF');
      expect(settings.enabled).toBe(true);
    });
  });

  describe('sendTelegramMessage', () => {
    it('returns error if bot_token is empty', async () => {
      const res = await sendTelegramMessage('', 12345, 'test message');
      expect(res.success).toBe(false);
      expect(res.error).toContain('لم يتم إعداد توكن البوت');
    });

    it('sends message via fetch when bot token is provided', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }))
      );

      const res = await sendTelegramMessage('valid-token', 12345, 'Hello world');
      expect(res.success).toBe(true);
      expect(res.messageId).toBe(99);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.telegram.org/botvalid-token/sendMessage',
        expect.objectContaining({
          method: 'POST',
        })
      );
    });
  });
});
