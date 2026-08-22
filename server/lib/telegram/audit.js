/**
 * Writes an actor-attributed audit entry for Telegram administrative actions.
 * Callers must pass explicit, allowlisted metadata; message bodies, chat
 * identifiers, bot tokens, and payroll values do not belong here.
 */
export async function writeTelegramAdminAudit(adminClient, {
  actorUserId,
  action,
  tableName,
  recordId = null,
  meta = {},
}) {
  const audit = await adminClient.from('admin_action_log').insert({
    user_id: actorUserId,
    action,
    table_name: tableName,
    record_id: recordId,
    meta,
  });
  if (audit.error) throw new Error(audit.error.message);
}
