import { telegramT } from '../core/i18n.js';
import { matchRiderMenuAction, riderMenuVisibleActions } from '../core/riderMenu.js';
import { readRiderDailyRows } from '../../riderDailyRows.js';


async function readLatestOrderDate(adminClient, employeeId) {
  const { data, error } = await adminClient
    .from('daily_orders')
    .select('date')
    .eq('employee_id', employeeId)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.date ?? null;
}

function isRealIsoDate(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * The orders-family action a rider's message names.
 *
 * Button text is resolved through the shared registry, so an Arabic label and its
 * English twin both land here — the same locale-agnostic property the self-service
 * parser relies on, and for the same reason: the keyboard on the rider's screen may
 * have been drawn before their language changed.
 *
 * Unrecognised text falls through to the menu, which is the pre-existing behaviour and
 * the friendlier one — a rider who typed something the bot does not understand gets the
 * menu rather than an error.
 */
export function parseRiderAction(rawText) {
  const text = rawText.trim();
  const [rawCommand, argument] = text.split(/\s+/u);
  const command = rawCommand?.split('@')[0]?.toLowerCase();
  const menuAction = matchRiderMenuAction(text);

  if (command === '/start' || command === '/menu') return { kind: 'menu' };
  if (menuAction === 'orders_latest') return { kind: 'orders', date: null };
  if (menuAction === 'orders_date') return { kind: 'date_help' };
  if (command === '/orders') {
    if (!argument) return { kind: 'orders', date: null };
    return isRealIsoDate(argument) ? { kind: 'orders', date: argument } : { kind: 'invalid_date' };
  }
  if (command === '/month' || menuAction === 'orders_month') return { kind: 'month' };
  if (command === '/target' || menuAction === 'orders_target') return { kind: 'target' };
  return { kind: 'menu' };
}

const formatNumber = (value) => Number(value ?? 0).toLocaleString('en-US');
const formatDate = (isoDate) => isoDate.split('-').reverse().join('-');

export function formatOrderReply(action, row, isoDate, locale) {
  // Every figure below is read straight off the row the RPC returned. The locale picks
  // the sentence; it never touches the arithmetic.
  const dailyOrders = formatNumber(row.daily_orders);
  const monthTotal = formatNumber(row.month_total);
  const target = Number(row.target_orders ?? 0);
  const remaining = Math.max(target - Number(row.month_total ?? 0), 0);
  const month = isoDate.slice(0, 7);

  if (action.kind === 'month') {
    return telegramT(locale, 'rider.orders.month', { month, monthTotal });
  }
  if (action.kind === 'target') {
    if (target <= 0) return telegramT(locale, 'rider.orders.no_target', { month });
    return telegramT(locale, 'rider.orders.target', {
      month, target: formatNumber(target), remaining: formatNumber(remaining),
    });
  }
  return telegramT(locale, 'rider.orders.day', {
    date: formatDate(isoDate), daily: dailyOrders, monthTotal,
  });
}

export async function readRiderFigures(adminClient, employeeId, requestedDate) {
  const reportDate = requestedDate ?? await readLatestOrderDate(adminClient, employeeId);
  if (!reportDate) return { reportDate: null, row: null };
  const rows = await readRiderDailyRows(adminClient, {
    monthYear: reportDate.slice(0, 7),
    date: reportDate,
    employeeIds: [employeeId],
  });
  return { reportDate, row: rows[0] ?? null };
}

/**
 * The main menu.
 *
 * The body is generated from the same registry that draws the keyboard, so the list a
 * rider reads and the buttons under it cannot fall out of step — the previous version
 * hand-listed a subset and had already drifted from the actual keyboard.
 *
 * No Markdown markers: this goes out without a parse mode, so the old `*bold*` was
 * reaching riders as literal asterisks. The rider's name is interpolated as plain text,
 * which for the same reason cannot carry markup.
 */
export function menuText(employeeName, locale) {
  return [
    telegramT(locale, 'rider.main_menu.greeting', { name: employeeName }),
    '',
    telegramT(locale, 'rider.main_menu.intro'),
    ...riderMenuVisibleActions().map((entry) => `• ${telegramT(locale, entry.labelKey)}`),
    '',
    telegramT(locale, 'rider.main_menu.hint'),
  ].join('\n');
}
