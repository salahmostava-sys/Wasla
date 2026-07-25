import { supabase } from '@services/supabase/client';
import { logError } from '@shared/lib/logger';

export interface TelegramSettings {
  id?: string;
  bot_token: string;
  admin_group_id: string | number | null;
  rider_message_template: string;
  enabled: boolean;
}

export interface RiderNotificationParams {
  employeeId: string;
  employeeName: string;
  telegramChatId: number | string;
  dateStr: string;
  dailyOrders: number;
  monthTotal: number;
  target: number;
}

export interface SendResult {
  success: boolean;
  messageId?: number;
  error?: string;
}

export const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات ({DATE})*:
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

const normalizeDatabaseChatId = (value: number | string | null): number | null => {
  if (value === null || value === '') return null;
  const numericValue = Number(value);
  return Number.isSafeInteger(numericValue) ? numericValue : null;
};

const normalizeTelegramSettings = (row: {
  id: string;
  bot_token: string | null;
  admin_group_id: number | null;
  rider_message_template: string | null;
  enabled: boolean | null;
}): TelegramSettings => ({
  id: row.id,
  bot_token: row.bot_token ?? '',
  admin_group_id: row.admin_group_id,
  rider_message_template: row.rider_message_template ?? DEFAULT_RIDER_TEMPLATE,
  enabled: row.enabled ?? true,
});

/**
 * Fetch system Telegram Settings from Supabase
 */
export async function getTelegramSettings(): Promise<TelegramSettings> {
  try {
    const { data, error } = await supabase
      .from('telegram_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      logError('[telegramService] Error fetching settings:', error);
    }

    if (data) {
      return normalizeTelegramSettings(data);
    }
  } catch (err) {
    logError('[telegramService] Exception fetching settings:', err);
  }

  return {
    bot_token: import.meta.env.VITE_TELEGRAM_BOT_TOKEN || '',
    admin_group_id: import.meta.env.VITE_TELEGRAM_ADMIN_GROUP_ID || null,
    rider_message_template: DEFAULT_RIDER_TEMPLATE,
    enabled: true,
  };
}

/**
 * Save/Update Telegram Settings
 */
export async function updateTelegramSettings(
  settings: Partial<TelegramSettings>
): Promise<TelegramSettings> {
  const current = await getTelegramSettings();
  const requestedAdminGroupId = settings.admin_group_id ?? current.admin_group_id;
  const adminGroupId = normalizeDatabaseChatId(requestedAdminGroupId);
  if (requestedAdminGroupId !== null && adminGroupId === null) {
    throw new Error('Telegram admin group id must be a safe integer');
  }
  const payload = {
    bot_token: settings.bot_token ?? current.bot_token,
    admin_group_id: adminGroupId,
    rider_message_template: settings.rider_message_template ?? current.rider_message_template,
    enabled: settings.enabled ?? current.enabled,
    updated_at: new Date().toISOString(),
  };

  if (current.id) {
    const { data, error } = await supabase
      .from('telegram_settings')
      .update(payload)
      .eq('id', current.id)
      .select()
      .single();

    if (error) {
      logError('[telegramService] Error updating settings:', error);
      throw error;
    }
    return normalizeTelegramSettings(data);
  }

  const { data, error } = await supabase
    .from('telegram_settings')
    .insert([payload])
    .select()
    .single();

  if (error) {
    logError('[telegramService] Error inserting settings:', error);
    throw error;
  }
  return normalizeTelegramSettings(data);
}

/**
 * Formats template placeholders with actual values
 */
export function formatRiderMessage(
  template: string,
  params: {
    employeeName: string;
    dateStr: string;
    dailyOrders: number;
    monthTotal: number;
    target: number;
    remaining: number;
  }
): string {
  return template
    .replace(/\{EMPLOYEE_NAME\}/g, params.employeeName)
    .replace(/\{DATE\}/g, params.dateStr)
    .replace(/\{DAILY_ORDERS\}/g, params.dailyOrders.toLocaleString('en-US'))
    .replace(/\{MONTH_TOTAL\}/g, params.monthTotal.toLocaleString('en-US'))
    .replace(/\{TARGET\}/g, params.target.toLocaleString('en-US'))
    .replace(/\{REMAINING\}/g, params.remaining.toLocaleString('en-US'));
}

/**
 * Direct Telegram API Call to send message
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string
): Promise<SendResult> {
  if (!botToken) {
    return { success: false, error: 'لم يتم إعداد توكن البوت (TELEGRAM_BOT_TOKEN)' };
  }

  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      logError('[telegramService] Telegram API error:', data);
      return { success: false, error: data.description || 'فشل إرسال الرسالة عبر تليجرام' };
    }

    return { success: true, messageId: data.result?.message_id };
  } catch (err: unknown) {
    logError('[telegramService] Network exception sending message:', err);
    const message = err instanceof Error ? err.message : 'خطأ في الاتصال بخدمة تليجرام';
    return { success: false, error: message };
  }
}

/**
 * Sends a daily order notification to a specific rider using configured template
 */
export async function sendRiderDailyNotification(
  params: RiderNotificationParams,
  settingsOverride?: TelegramSettings
): Promise<SendResult> {
  const settings = settingsOverride || (await getTelegramSettings());

  if (!settings.enabled) {
    return { success: false, error: 'إشعارات التليجرام معطلة حالياً في الإعدادات' };
  }

  if (!params.telegramChatId) {
    return { success: false, error: `المندوب ${params.employeeName} غير مرتبط بحساب تليجرام` };
  }

  const remaining = Math.max(params.target - params.monthTotal, 0);
  const text = formatRiderMessage(settings.rider_message_template, {
    employeeName: params.employeeName,
    dateStr: params.dateStr,
    dailyOrders: params.dailyOrders,
    monthTotal: params.monthTotal,
    target: params.target,
    remaining,
  });

  const res = await sendTelegramMessage(settings.bot_token, params.telegramChatId, text);

  // Log in notification logs table silently
  try {
    const databaseChatId = normalizeDatabaseChatId(params.telegramChatId);
    if (databaseChatId === null) {
      throw new Error('Telegram chat id cannot be represented safely in the notification log');
    }
    await supabase.from('telegram_notification_logs').insert([
      {
        employee_id: params.employeeId,
        chat_id: databaseChatId,
        message_type: 'daily_orders',
        message_text: text,
        status: res.success ? 'sent' : 'failed',
        error_message: res.error || null,
      },
    ]);
  } catch (logErr) {
    logError('[telegramService] Error writing notification log:', logErr);
  }

  return res;
}
