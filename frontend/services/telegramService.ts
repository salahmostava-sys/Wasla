import { callServerFunction } from '@services/serverFunction';

export interface TelegramSettings {
  bot_token: string;
  bot_token_configured: boolean;
  admin_group_id: string | number | null;
  rider_message_template: string;
  enabled: boolean;
}

export interface RiderNotificationParams {
  employeeId: string;
  dateStr: string;
  /** The business day the figures describe, as YYYY-MM-DD. Keys one-per-day. */
  notificationDate: string;
  dailyOrders: number;
  monthTotal: number;
  target: number;
}

export interface SendResult {
  success: boolean;
  messageId?: number;
  /** Set when this rider already had a daily message for that date; nothing was re-sent. */
  alreadySent?: boolean;
  error?: string;
}

type PublicTelegramSettings = Omit<TelegramSettings, 'bot_token'>;

export const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات ({DATE})*:
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

function editableTelegramSettings(settings: PublicTelegramSettings): TelegramSettings {
  return {
    bot_token: '',
    bot_token_configured: settings.bot_token_configured,
    admin_group_id: settings.admin_group_id,
    rider_message_template: settings.rider_message_template,
    enabled: settings.enabled,
  };
}

export async function getTelegramSettings(): Promise<TelegramSettings> {
  const settings = await callServerFunction<PublicTelegramSettings>('telegram', {
    action: 'get_settings',
  });
  return editableTelegramSettings(settings);
}

export async function updateTelegramSettings(
  settings: TelegramSettings,
): Promise<TelegramSettings> {
  const request: Record<string, unknown> = {
    action: 'update_settings',
    admin_group_id: settings.admin_group_id === '' ? null : settings.admin_group_id,
    rider_message_template: settings.rider_message_template,
    enabled: settings.enabled,
  };
  const newBotToken = settings.bot_token.trim();
  if (newBotToken) request.bot_token = newBotToken;

  const savedSettings = await callServerFunction<PublicTelegramSettings>('telegram', request);
  return editableTelegramSettings(savedSettings);
}

export function formatRiderMessage(
  template: string,
  params: {
    employeeName: string;
    dateStr: string;
    dailyOrders: number;
    monthTotal: number;
    target: number;
    remaining: number;
  },
): string {
  return template
    .replace(/\{EMPLOYEE_NAME\}/g, params.employeeName)
    .replace(/\{DATE\}/g, params.dateStr)
    .replace(/\{DAILY_ORDERS\}/g, params.dailyOrders.toLocaleString('en-US'))
    .replace(/\{MONTH_TOTAL\}/g, params.monthTotal.toLocaleString('en-US'))
    .replace(/\{TARGET\}/g, params.target.toLocaleString('en-US'))
    .replace(/\{REMAINING\}/g, params.remaining.toLocaleString('en-US'));
}

export function sendTelegramSettingsTest(
  chatId: number | string,
  text: string,
): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', {
    action: 'settings_test',
    chat_id: chatId,
    text,
  });
}

export function sendEmployeeTelegramTest(employeeId: string): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', {
    action: 'employee_test',
    employee_id: employeeId,
  });
}

export function sendRiderDailyNotification(
  params: RiderNotificationParams,
): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', {
    action: 'rider_daily',
    employee_id: params.employeeId,
    date_str: params.dateStr,
    notification_date: params.notificationDate,
    daily_orders: params.dailyOrders,
    month_total: params.monthTotal,
    target: params.target,
  });
}
