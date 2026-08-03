export async function readTelegramSettings(adminClient) {
  const { data: settings, error } = await adminClient
    .from('telegram_settings')
    .select('id, bot_token, admin_group_id, admin_personal_chat_id, rider_message_template, enabled')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (error.message && error.message.includes('admin_personal_chat_id')) {
      const { data: fallbackSettings, error: fallbackErr } = await adminClient
        .from('telegram_settings')
        .select('id, bot_token, admin_group_id, rider_message_template, enabled')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (fallbackErr) throw new Error(fallbackErr.message);
      return fallbackSettings;
    }
    throw new Error(error.message);
  }
  return settings;
}
