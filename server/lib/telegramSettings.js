/**
 * Column sets tried in order, widest first.
 *
 * PostgREST rejects a select naming a column that does not exist, so a deployment
 * whose database is behind the code would get no settings at all rather than the
 * columns it does have — and for the Telegram webhook that means the production
 * rider bot stops answering. The existing `admin_personal_chat_id` fallback already
 * established this pattern; the multi-bot columns join the same ladder.
 *
 * Each step lists what it drops so the defaults below stay in step with it.
 */
const SETTINGS_COLUMN_SETS = [
  // Current schema, once 20260817120000_telegram_multi_bot_foundation.sql is applied.
  'id, bot_token, operations_bot_token, executive_bot_token, admin_group_id, operations_group_id, admin_personal_chat_id, group_language_mode, rider_message_template, enabled',
  // Before the multi-bot migration.
  'id, bot_token, admin_group_id, admin_personal_chat_id, rider_message_template, enabled',
  // Before admin_personal_chat_id.
  'id, bot_token, admin_group_id, rider_message_template, enabled',
];

/**
 * Defaults for columns a narrower select could not read.
 *
 * Applied as a base rather than a patch so the returned row always has the same
 * shape. Callers — the bot registry especially — then read a missing operations
 * token as "not configured", which is the fail-closed reading, instead of
 * `undefined` flowing into a secret derivation.
 */
const SETTINGS_DEFAULTS = Object.freeze({
  operations_bot_token: null,
  executive_bot_token: null,
  operations_group_id: null,
  admin_personal_chat_id: null,
  group_language_mode: null,
});

/** Only these errors mean a narrower select can legitimately recover. */
function isMissingSettingsColumnError(error) {
  return error?.code === 'PGRST204' || error?.code === '42703';
}

/**
 * Index of the column set that names the multi-bot columns.
 *
 * Reading past it means 20260817120000_telegram_multi_bot_foundation.sql has not
 * been applied to the connected database. That is a legitimate, expected state —
 * the migration ships in source ahead of being applied — and the difference matters
 * to exactly one caller: the management UI, which must say "not activated yet"
 * rather than "not configured". Everything else keeps reading the defaults.
 */
const MULTI_BOT_COLUMN_SET_INDEX = 0;

/**
 * Reads the settings row and reports WHICH schema answered.
 *
 * Split out from `readTelegramSettings` rather than replacing it because the
 * webhook, the alerts cron and every delivery path want the row and nothing else;
 * making them all destructure a wrapper would be churn with no reader.
 *
 * `multiBotColumnsAvailable` is false when the widest select failed on a missing
 * column, and — importantly — is never false because of a permission, network or
 * generic database error: those still throw, so a genuine failure cannot be
 * misreported to the UI as "the migration is pending".
 *
 * @returns {Promise<{settings: object|null, multiBotColumnsAvailable: boolean}>}
 */
export async function readTelegramSettingsWithSchema(adminClient) {
  let lastError = null;

  for (const [index, columns] of SETTINGS_COLUMN_SETS.entries()) {
    const { data: settings, error } = await adminClient
      .from('telegram_settings')
      .select(columns)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error) {
      return {
        settings: settings ? { ...SETTINGS_DEFAULTS, ...settings } : null,
        multiBotColumnsAvailable: index <= MULTI_BOT_COLUMN_SET_INDEX,
      };
    }
    lastError = error;
    if (!isMissingSettingsColumnError(error)) throw error;
  }

  throw lastError;
}

export async function readTelegramSettings(adminClient) {
  const { settings } = await readTelegramSettingsWithSchema(adminClient);
  return settings;
}
