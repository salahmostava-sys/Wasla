/**
 * Which language to answer a Telegram user in.
 *
 * Wasla supports Arabic and English. `employees.preferred_language` is constrained
 * to exactly `('ar','en')` — a 'ur' option existed once and was migrated away in
 * 20260404010000 — so two locales is the schema's answer, not a simplification.
 *
 * Arabic is the fallback rather than English. The riders are the users, the group's
 * operating language is Arabic, and an unrecognised `language_code` is far more
 * likely to be an Arabic variant or a device quirk than a genuine English speaker.
 */

/** The two supported locales. */
export const TELEGRAM_LOCALES = Object.freeze(['ar', 'en']);

/** Used whenever nothing better is known. */
export const TELEGRAM_DEFAULT_LOCALE = 'ar';

/**
 * Reduces a BCP-47-ish tag to a supported locale, or null if it is neither.
 *
 * Only the primary subtag is consulted: `ar-SA`, `ar-EG` and `ar` are one language
 * for our purposes, as are `en-US`, `en-GB` and `en`. Underscores are accepted
 * alongside hyphens because platform locale strings arrive both ways (`ar_SA`).
 *
 * Returns null rather than the default so callers can tell "said nothing usable"
 * from "asked for Arabic" — the resolver below needs that difference to know
 * whether to keep looking down the priority list.
 */
export function normalizeTelegramLocale(value) {
  if (typeof value !== 'string') return null;
  const primary = value.trim().toLowerCase().split(/[-_]/u)[0];
  return TELEGRAM_LOCALES.includes(primary) ? primary : null;
}

/**
 * Resolves a private user's locale by the §27 priority.
 *
 *   1. saved Telegram preference   — an explicit choice made in the bot
 *   2. Telegram `user.language_code` — their device/app language
 *   3. Wasla `preferred_language`   — what the office recorded for them
 *   4. Arabic
 *
 * The saved preference wins over everything, including the Wasla column, and that
 * ordering is the point of having it: a rider whose file says Arabic but who taps
 * "English" in the bot is telling us something the file does not know. It also
 * means the office changing the column later does not silently override a choice
 * the rider made — which would look like the bot randomly switching language.
 *
 * The device language beats the Wasla column because it is current and the column
 * is often a default nobody revisited after data entry.
 */
export function resolveTelegramLocale({
  savedPreference,
  telegramLanguageCode,
  employeePreferredLanguage,
} = {}) {
  return normalizeTelegramLocale(savedPreference)
    ?? normalizeTelegramLocale(telegramLanguageCode)
    ?? normalizeTelegramLocale(employeePreferredLanguage)
    ?? TELEGRAM_DEFAULT_LOCALE;
}

/**
 * Group language modes.
 *
 * A group message is one message shown to every member, so per-member language is
 * impossible — Telegram has no mechanism for it. `bilingual` is therefore the
 * honest default for a mixed-language operations team: rendering both on one line
 * is the only arrangement where nobody is excluded and nothing is sent twice.
 */
export const TELEGRAM_GROUP_LANGUAGE_MODES = Object.freeze(['ar', 'en', 'bilingual']);

/** The recommended default from §30. */
export const TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE = 'bilingual';

/** Narrows a stored/configured group mode, falling back to bilingual. */
export function normalizeGroupLanguageMode(value) {
  if (typeof value !== 'string') return TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE;
  const mode = value.trim().toLowerCase();
  return TELEGRAM_GROUP_LANGUAGE_MODES.includes(mode) ? mode : TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE;
}

/**
 * The locales a group message must be rendered in, in display order.
 *
 * Returning a list rather than a single locale is what lets the formatter treat
 * bilingual as the ordinary case instead of a special case bolted on beside it.
 */
export function groupLocalesForMode(value) {
  const mode = normalizeGroupLanguageMode(value);
  return mode === 'bilingual' ? Object.freeze(['ar', 'en']) : Object.freeze([mode]);
}
