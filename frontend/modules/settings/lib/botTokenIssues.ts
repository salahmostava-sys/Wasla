/**
 * Shape check for a Telegram bot token, before it is saved.
 *
 * The field is type=password, which made Chrome autofill the admin's own saved
 * credential into it. A password of 20+ characters would have passed the server's
 * length check and been written to telegram_settings.bot_token in plain text.
 *
 * Checking the actual format catches that, and every ordinary paste mistake, with
 * a message that says what is wrong instead of "must contain at least 20
 * character(s)".
 */

import { tl as defaultTl, type Tl } from '@app/i18n/literals';

/** BotFather issues `<numeric bot id>:<secret>` — the colon is the giveaway. */
const BOT_TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{30,}$/u;

/**
 * Returns null when the token is fine or intentionally left blank (blank means
 * "keep the stored one"), otherwise an explanation of what is wrong in the UI language.
 * Components pass their `useTl()` so the message follows a language switch.
 */
export function findBotTokenIssue(token: string, tl: Tl = defaultTl): string | null {
  const trimmed = token.trim();
  if (trimmed === '') return null;

  if (!trimmed.includes(':')) {
    return tl('هذه الصيغة ليست توكن بوت. يبدأ التوكن بأرقام تليها نقطتان، مثل 123456789:ABCdef... — اترك الحقل فارغاً إذا لم ترغب في تغييره.');
  }
  if (!BOT_TOKEN_PATTERN.test(trimmed)) {
    return tl('صيغة التوكن غير صحيحة. المفروض أرقام، بعدها نقطتين، بعدها 30 حرف على الأقل من حروف وأرقام و _ و -.');
  }
  return null;
}
