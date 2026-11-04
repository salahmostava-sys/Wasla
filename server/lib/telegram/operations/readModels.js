/** Admin-facing read models and formatters for pending requests and rider status. */

import { riyadhToday as riyadhDate } from '../core/time.js';
import { readCurrentVehicle } from '../rider/common.js';

const ADMIN_PENDING_LIST_LIMIT = 10;

const ADMIN_RIDERS_LIST_LIMIT = 20;

/** Newest pending requests plus the real total, which can exceed the list. */
export async function getPendingRequestsPage(adminClient) {
  const { data, error, count } = await adminClient
    .from('telegram_rider_requests')
    .select('id, request_type, description, requested_date, created_at, employees(name)', { count: 'exact' })
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(ADMIN_PENDING_LIST_LIMIT);

  if (error) throw new Error(error.message);
  const items = data || [];
  return { items, total: count ?? items.length };
}

export async function getOperationsDailyStats(adminClient, todayDate) {
  const today = todayDate ?? riyadhDate();
  const results = await Promise.all([
    adminClient.from('daily_orders').select('*', { count: 'exact', head: true }).eq('date', today),
    adminClient.from('employees').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    adminClient.from('telegram_rider_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  // A failed count used to read as `undefined ?? 0` and was reported as a real 0.
  const failed = results.find((result) => result?.error);
  if (failed) throw new Error(failed.error.message);
  const [{ count: dailyOrdersCount }, { count: activeRidersCount }, { count: pendingRequestsCount }] = results;

  return {
    date: today,
    dailyOrders: dailyOrdersCount ?? 0,
    activeRiders: activeRidersCount ?? 0,
    pendingRequests: pendingRequestsCount ?? 0,
  };
}

/** First riders for the admin list plus the real number of linked active riders. */
export async function getRidersStatusPage(adminClient) {
  const { data: riders, error, count } = await adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, status', { count: 'exact' })
    .eq('status', 'active')
    .not('telegram_chat_id', 'is', null)
    .limit(ADMIN_RIDERS_LIST_LIMIT);

  if (error) throw new Error(error.message);
  const items = riders || [];
  return { items, total: count ?? items.length };
}

/** Admin-chat text for the pending-requests list. */
export function formatPendingRequestsList({ items, total }) {
  if (!items.length) return '✅ لا توجد طلبات معلقة حالياً.';
  const heading = total > items.length
    ? `📋 الطلبات المعلقة بانتظار الاعتماد (${total}) — أحدث ${items.length}:`
    : `📋 الطلبات المعلقة بانتظار الاعتماد (${total}):`;
  const lines = [heading, ''];
  items.forEach((reqItem, idx) => {
    lines.push(`${idx + 1}. ${reqItem.employees?.name ?? 'مندوب'} - ${reqItem.request_type}`);
    lines.push(`   التفاصيل: ${reqItem.description}`);
    if (reqItem.requested_date) lines.push(`   التاريخ: ${reqItem.requested_date}`);
    lines.push(`   رقم الطلب: ${reqItem.id}`);
    lines.push('');
  });
  return lines.join('\n');
}

/**
 * Admin-chat text for the linked active riders list. The Telegram chat id is shown
 * only with `showSensitive: true`; the default hides it (deny by default).
 */
export function formatRidersStatusList({ items, total }, { showSensitive = false } = {}) {
  if (!items.length) return 'لا يوجد مندوبين نشطين مرتبطين بتليجرام حالياً.';
  const heading = total > items.length
    ? `🛵 قائمة المندوبين النشطين المرتبطين بالتليجرام (${total}) — أول ${items.length}:`
    : `🛵 قائمة المندوبين النشطين المرتبطين بالتليجرام (${total}):`;
  const lines = [heading, ''];
  items.forEach((r, idx) => {
    lines.push(showSensitive
      ? `${idx + 1}. ${r.name} (Chat ID: ${r.telegram_chat_id})`
      : `${idx + 1}. ${r.name}`);
  });
  return lines.join('\n');
}

/**
 * Escapes free text for use as one value inside a PostgREST `.or(...)` filter.
 *
 * PostgREST parses `or=(a.ilike.%x%,b.ilike.%y%)` as a comma-separated list with
 * parenthesis nesting, so raw user text is a filter-injection vector: a comma
 * ends the current condition and starts another, and parentheses open a nested
 * logic group. `/find a,b.eq.c` was therefore an attacker-controlled query
 * fragment, and `%` / `_` additionally act as LIKE wildcards.
 *
 * The fix is PostgREST's own quoting rule rather than stripping characters:
 * a double-quoted value is taken literally, with `\` and `"` backslash-escaped
 * inside it. LIKE metacharacters are escaped separately, since quoting makes a
 * value literal to the *filter parser* but `ilike` still interprets `%` and `_`.
 */
function postgrestLikePattern(rawValue) {
  const likeEscaped = String(rawValue).replace(/([\\%_])/gu, '\\$1');
  const quoted = likeEscaped.replace(/(["\\])/gu, '\\$1');
  return `"%${quoted}%"`;
}

export async function searchRiderForAdmin(adminClient, query) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return { kind: 'empty' };

  let empQuery = adminClient
    .from('employees')
    .select('id, name, name_en, national_id, phone, status, city, residency_expiry, license_expiry, telegram_chat_id, telegram_username');

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanQuery)) {
    empQuery = empQuery.eq('id', cleanQuery);
  } else if (/^\d+$/.test(cleanQuery)) {
    // Digits only by construction, so nothing to escape — but still quoted, so a
    // future relaxation of this branch cannot silently reintroduce injection.
    empQuery = empQuery.or(
      `national_id.ilike."%${cleanQuery}%",phone.ilike."%${cleanQuery}%",telegram_chat_id.eq.${cleanQuery}`,
    );
  } else {
    const pattern = postgrestLikePattern(cleanQuery);
    empQuery = empQuery.or(`name.ilike.${pattern},name_en.ilike.${pattern}`);
  }

  const { data: employees, error } = await empQuery.limit(10);
  if (error) throw new Error(error.message);
  if (!employees?.length) return { kind: 'not_found', query: cleanQuery };
  if (employees.length > 1) return { kind: 'multiple', query: cleanQuery, employees };

  const emp = employees[0];
  let vehicle = null;
  try {
    const assignment = await readCurrentVehicle(adminClient, emp.id);
    vehicle = assignment?.vehicles || null;
  } catch {
    vehicle = null;
  }

  let latestDate = null;
  try {
    const { data: orderData } = await adminClient
      .from('daily_orders')
      .select('date')
      .eq('employee_id', emp.id)
      .order('date', { ascending: false })
      .limit(1)
      .maybeSingle();
    latestDate = orderData?.date ?? null;
  } catch {
    latestDate = null;
  }

  const today = riyadhDate();
  const monthYear = (latestDate || today).slice(0, 7);

  let orderRow = null;
  if (latestDate) {
    try {
      const { data: rows } = await adminClient.rpc('rider_daily_notification_rows', {
        p_month_year: monthYear,
        p_date: latestDate,
        p_employee_ids: [emp.id],
      });
      orderRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      orderRow = null;
    }
  }

  return {
    kind: 'single',
    employee: emp,
    vehicle,
    orderRow,
    latestDate,
    monthYear,
  };
}

/**
 * The Telegram link line of the rider card. The username is shown to every viewer;
 * the chat id (the fallback when there is no username) only with the sensitive-data
 * permission, so a viewer without it sees the link state and nothing else.
 */
function telegramLinkStatus(emp, showSensitive) {
  if (!emp.telegram_chat_id) return '❌ غير مربوط';
  if (emp.telegram_username) return `✅ مربوط (@${emp.telegram_username})`;
  return showSensitive ? `✅ مربوط (ID: ${emp.telegram_chat_id})` : '✅ مربوط';
}

/**
 * `showSensitive: false` leaves the national id, phone and Telegram chat id out;
 * the default keeps every existing caller's output unchanged.
 */
export function formatAdminRiderCard(data, { showSensitive = true } = {}) {
  const { employee: emp, vehicle, orderRow, latestDate, monthYear } = data;
  const statusEmoji = emp.status === 'active' ? '🟢 نشط' : '🔴 غير نشط';
  const tgStatus = telegramLinkStatus(emp, showSensitive);

  const lines = [
    '🛵 بطاقة بيانات المندوب:',
    '━━━━━━━━━━━━━━━━━━',
    `👤 الاسم: ${emp.name}`,
    `💼 الحالة: ${statusEmoji}`,
  ];
  if (showSensitive) {
    lines.push(`🪪 رقم الهوية / الإقامة: ${emp.national_id || 'غير مسجل'}`);
    lines.push(`📞 رقم الجوال: ${emp.phone || 'غير مسجل'}`);
  }

  if (emp.city) lines.push(`🏙️ المدينة / الفرع: ${emp.city}`);
  lines.push(`📱 حالة التليجرام: ${tgStatus}`);
  lines.push('');

  if (vehicle) {
    const vName = [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ') || vehicle.type || 'مركبة';
    lines.push(`🚗 المركبة المسندة: ${vName}`);
    lines.push(`🔢 رقم اللوحة: ${vehicle.plate_number_en || vehicle.plate_number}`);
  } else {
    lines.push('🚗 المركبة: لا توجد مركبة مسندة حالياً');
  }
  lines.push('');

  if (orderRow) {
    const daily = Number(orderRow.daily_orders ?? 0).toLocaleString('en-US');
    const month = Number(orderRow.month_total ?? 0).toLocaleString('en-US');
    const target = Number(orderRow.target_orders || 0);
    const remaining = Math.max(target - Number(orderRow.month_total || 0), 0);

    lines.push('📊 إحصائيات الإنجاز والطلبات:');
    if (latestDate) {
      const formattedLatestDate = latestDate.split('-').reverse().join('-');
      lines.push(`📦 طلبات آخر يوم (${formattedLatestDate}): ${daily} طلب`);
    }
    lines.push(`📈 إجمالي الشهر (${monthYear}): ${month} طلب`);
    if (target > 0) {
      lines.push(`🎯 التارجت الشهري: ${target.toLocaleString('en-US')} طلب (المتبقي: ${remaining.toLocaleString('en-US')})`);
    }
  } else {
    lines.push('📊 الطلبات: لا توجد طلبات مسجلة');
  }

  return lines.join('\n');
}

export function formatMultipleRidersFound(query, employees, { showSensitive = true } = {}) {
  const lines = [
    `🔍 نتائج البحث عن: ${query} (تم العثور على ${employees.length}):`,
    '━━━━━━━━━━━━━━━━━━',
  ];
  employees.forEach((emp, i) => {
    lines.push(`${i + 1}. ${emp.name} (${emp.status === 'active' ? '🟢' : '🔴'})`);
    if (showSensitive) lines.push(`   🪪 ${emp.national_id || 'بدون إقامة'} | 📞 ${emp.phone || 'بدون جوال'}`);
    lines.push(`   🔎 للتفاصيل أرسل: /find ${showSensitive ? (emp.national_id || emp.id) : emp.id}`);
    lines.push('');
  });
  return lines.join('\n');
}
