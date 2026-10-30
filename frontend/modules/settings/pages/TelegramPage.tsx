import TelegramSettingsContent from '@modules/settings/components/TelegramSettingsContent';

/**
 * Telegram has its own page rather than a tab inside Settings: day-to-day work (requests,
 * campaigns, rider broadcasts) happens here, so it should be one click from the sidebar
 * instead of buried under configuration. Access is unchanged — it still rides on the
 * `settings` permission, so moving it out grants nobody anything new. The content
 * carries its own title bar (with the bot inspector and the on/off switch), which serves
 * as the page header.
 */
export default function TelegramPage() {
  return <TelegramSettingsContent />;
}
