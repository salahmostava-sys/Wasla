import type { Employee } from '@modules/orders/types';

/**
 * Riders reachable on Telegram right now: linked, and not individually opted out.
 *
 * This is all the client decides. Which day has orders, what the month total is
 * and which target applies are all worked out by the server from daily_orders
 * (see rider_daily_notification_rows) — duplicating that here would let the
 * message and the database drift apart.
 */
export const telegramRecipients = (employees: Employee[]) =>
  employees.filter((e) => e.telegram_chat_id && e.telegram_notifications_enabled !== false);
