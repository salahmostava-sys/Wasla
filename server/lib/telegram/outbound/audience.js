/**
 * Telegram audience: who is linked, who is eligible, and which of them already
 * have a send recorded for a day. Read-only helpers shared by the broadcast,
 * campaign, salary-slip and violation-notice senders.
 */

// Telegram tolerates roughly 30 messages/second to distinct users. Staying well
// under that matters more than finishing fast: a 429 from Telegram would record
// real sends as failed.
export const BATCH_SEND_CONCURRENCY = 5;

export async function mapWithConcurrency(items, limit, worker) {
  const results = [];
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

const TELEGRAM_LOG_LOOKUP_CHUNK = 100;

// Keep each PostgREST `in` filter comfortably below URL limits. The maximum batch
// is 2,000 riders, so a single filter containing every UUID is too large.
export const chunkEmployeeIds = (employeeIds) => Array.from(
  { length: Math.ceil(employeeIds.length / TELEGRAM_LOG_LOOKUP_CHUNK) },
  (_, index) => employeeIds.slice(
    index * TELEGRAM_LOG_LOOKUP_CHUNK,
    (index + 1) * TELEGRAM_LOG_LOOKUP_CHUNK,
  ),
);

export async function readExistingSendEmployeeIds(adminClient, date, messageType, employeeIds) {
  const pages = await mapWithConcurrency(
    chunkEmployeeIds(employeeIds),
    BATCH_SEND_CONCURRENCY,
    async (chunk) => {
      const { data, error } = await adminClient
        .from('telegram_notification_logs')
        .select('employee_id')
        .eq('notification_date', date)
        .eq('message_type', messageType)
        .in('status', ['pending', 'sent'])
        .in('employee_id', chunk);
      if (error) throw new Error(error.message);
      return Array.isArray(data) ? data : [];
    },
  );

  return new Set(pages.flat().map((row) => row.employee_id));
}

const TELEGRAM_AUDIENCE_PAGE_SIZE = 500;
const TELEGRAM_AUDIENCE_SELECT = [
  'id',
  'name',
  'status',
  'sponsorship_status',
  'telegram_chat_id',
  'telegram_username',
  'telegram_notifications_enabled',
  'telegram_first_used_at',
  'telegram_last_used_at',
  'telegram_usage_count',
  'telegram_last_action',
  'preferred_language',
].join(', ');

export function uniqueEmployeeIds(employeeIds) {
  return [...new Set(employeeIds)];
}

export async function readTelegramAudienceRows(adminClient, employeeIds) {
  const requestedIds = employeeIds ? uniqueEmployeeIds(employeeIds) : null;
  const chunks = requestedIds ? chunkEmployeeIds(requestedIds) : [null];

  const pages = [];
  for (const chunk of chunks) {
    let from = 0;
    while (true) {
      let query = adminClient
        .from('employees')
        .select(TELEGRAM_AUDIENCE_SELECT)
        .order('telegram_last_used_at', { ascending: false, nullsFirst: false })
        .order('name', { ascending: true })
        .range(from, from + TELEGRAM_AUDIENCE_PAGE_SIZE - 1);

      query = chunk
        ? query.in('id', chunk)
        : query.not('telegram_chat_id', 'is', null);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = Array.isArray(data) ? data : [];
      pages.push(...rows);
      if (rows.length < TELEGRAM_AUDIENCE_PAGE_SIZE) break;
      from += TELEGRAM_AUDIENCE_PAGE_SIZE;
    }
  }

  return pages;
}

export function isTelegramAudienceEligible(employee) {
  return Boolean(employee.telegram_chat_id)
    && employee.telegram_notifications_enabled !== false
    && employee.status !== 'inactive'
    && employee.status !== 'ended'
    && employee.sponsorship_status !== 'absconded'
    && employee.sponsorship_status !== 'terminated';
}

export async function readTelegramAudience(adminClient, { includeRows = true } = {}) {
  const rows = await readTelegramAudienceRows(adminClient);
  const recentCutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);

  return {
    linked: rows.length,
    eligible: rows.filter(isTelegramAudienceEligible).length,
    used: rows.filter((row) => Number(row.telegram_usage_count ?? 0) > 0).length,
    used_last_30_days: rows.filter((row) => (
      row.telegram_last_used_at
      && new Date(row.telegram_last_used_at).getTime() >= recentCutoff
    )).length,
    rows: includeRows
      ? rows.map((row) => ({
          employee_id: row.id,
          employee_name: row.name,
          employee_status: row.status,
          telegram_username: row.telegram_username,
          notifications_enabled: row.telegram_notifications_enabled !== false,
          first_used_at: row.telegram_first_used_at,
          last_used_at: row.telegram_last_used_at,
          usage_count: Number(row.telegram_usage_count ?? 0),
          last_action: row.telegram_last_action,
          eligible: isTelegramAudienceEligible(row),
        }))
      : [],
  };
}
