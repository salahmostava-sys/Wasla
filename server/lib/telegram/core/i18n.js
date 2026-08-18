/**
 * Server-side translation for Telegram messages.
 *
 * ── The problem this replaces ───────────────────────────────────────────────
 *
 * Today every Telegram string is an Arabic literal inlined at its use site, and
 * telegramRiderSelfService.js is 58 KB largely because of it. Adding English by the
 * obvious route — branching at each site — doubles that, and worse, invites the
 * branch to be placed around the QUERY rather than around the formatting. Once one
 * handler reads `if (locale === 'en') { …query… } else { …query… }`, the two paths
 * drift, and a rider's numbers depend on their phone's language.
 *
 * So the rule this module exists to enforce: fetch once, format twice. Data access
 * knows nothing about locale; only rendering does.
 *
 * ── Deliberately not the frontend's i18n ────────────────────────────────────
 *
 * frontend/app/i18n is a React/browser layer. Importing it here would drag browser
 * assumptions into a serverless function and couple bot copy to UI copy, which have
 * different lengths, different escaping (Telegram Markdown), and different reviewers.
 * The catalog below is small and grows with the bot.
 */

import { TELEGRAM_DEFAULT_LOCALE, groupLocalesForMode, normalizeTelegramLocale } from './locale.js';
import { TELEGRAM_RIDER_MESSAGES } from './riderCatalog.js';

/**
 * The message catalog: flat dotted keys → { ar, en }.
 *
 * Flat rather than nested so a key is a single string that greps cleanly and cannot
 * be assembled at runtime from fragments — a key built by concatenation is a key no
 * search finds and no completeness test can enumerate.
 *
 * T1 seeds only the strings the foundation itself needs: refusals, and the shared
 * labels the group formatter uses. Feature copy arrives with its feature in T2–T6,
 * which keeps the catalog honest instead of full of speculative keys.
 */
const TELEGRAM_CORE_MESSAGES = Object.freeze({
  'common.not_available': {
    ar: 'هذه الخدمة غير متاحة.',
    en: 'This service is not available.',
  },
  'common.error': {
    ar: 'تعذر تنفيذ طلبك حالياً. حاول مرة أخرى بعد قليل.',
    en: 'Your request could not be completed. Please try again shortly.',
  },
  'common.too_many_requests': {
    ar: 'طلبات كثيرة في وقت قصير. حاول مرة أخرى بعد دقيقة.',
    en: 'Too many requests. Please try again in a minute.',
  },
  'common.service_disabled': {
    ar: 'خدمة الاستعلامات متوقفة مؤقتاً.',
    en: 'The service is temporarily disabled.',
  },
  'auth.not_authorized': {
    ar: 'غير مصرّح لك بهذا الإجراء.',
    en: 'You are not authorized for this action.',
  },
  'auth.not_linked': {
    ar: 'حسابك غير مربوط. تواصل مع الإدارة لتفعيل الخدمة.',
    en: 'Your account is not linked. Contact administration to activate the service.',
  },
  'auth.employee_inactive': {
    ar: 'حساب الموظف غير نشط. تواصل مع الإدارة.',
    en: 'This employee account is not active. Contact administration.',
  },
  // One Telegram chat resolving to two employees. Distinct from `not_linked`: the
  // rider did nothing wrong and there is nothing they can do about it, so the
  // message sends them to the office rather than to the linking instructions.
  'auth.link_ambiguous': {
    ar: 'تعذر تحديد حسابك. تواصل مع الإدارة لتصحيح الربط.',
    en: 'Your account could not be identified. Contact administration to correct the link.',
  },
  // ── Rider bot: first contact ──
  //
  // The one message an unlinked rider ever sees, so it is the first thing that had
  // to become bilingual: whoever is reading it has no account yet, which means the
  // office has recorded no language preference for them and `language_code` from
  // their Telegram app is the only signal there is.
  // No Markdown markers: rider replies go out with no parse_mode, so `*text*` reached
  // riders as literal asterisks. See the header of riderCatalog.js.
  'rider.welcome_title': {
    ar: '👋 أهلاً بك في بوت وصلة',
    en: '👋 Welcome to the Wasla bot',
  },
  'rider.welcome_chat_id_label': {
    ar: '🆔 معرف حسابك في تليجرام (Chat ID):',
    en: '🆔 Your Telegram account id (Chat ID):',
  },
  'rider.welcome_steps_title': {
    ar: '📌 خطوات التفعيل:',
    en: '📌 Activation steps:',
  },
  'rider.welcome_step_send_id': {
    ar: '1. انسخ هذا المعرف وأرسله للمشرف أو سجله في ملفك بلوحة التحكم.',
    en: '1. Copy this id and send it to your supervisor, or record it in your profile.',
  },
  'rider.welcome_step_after_link': {
    ar: '2. بمجرد ربط الحساب، ستظهر لك القائمة التفاعلية بالأسفل فوراً لجميع الخدمات.',
    en: '2. Once your account is linked, the service menu appears below straight away.',
  },
  // Says nothing about payroll. Naming what was refused confirms to whoever asked
  // that the surface exists and is worth probing from another angle.
  'deny.not_available_here': {
    ar: 'هذه المعلومات غير متاحة في هذه المحادثة.',
    en: 'This information is not available in this chat.',
  },
  'field.rider': { ar: 'المندوب', en: 'Rider' },
  'field.expiry': { ar: 'الانتهاء', en: 'Expiry' },
  'field.remaining': { ar: 'المتبقي', en: 'Remaining' },
  'field.cost': { ar: 'التكلفة', en: 'Cost' },
  'field.status': { ar: 'الحالة', en: 'Status' },
  'field.days': { ar: 'يوم', en: 'days' },
  'alert.residency_title': { ar: 'تنبيه إقامة', en: 'Residency Alert' },
  'alert.license_title': { ar: 'تنبيه رخصة قيادة', en: 'Driving Licence Alert' },
  'alert.insurance_title': { ar: 'تنبيه تأمين صحي', en: 'Health Insurance Alert' },
  'alert.action_required': { ar: 'يتطلب إجراء', en: 'Action Required' },
});

/**
 * The runtime catalog: the foundation's own strings plus the rider feature copy.
 *
 * Merged rather than kept as two catalogs with two lookups, because `telegramT` being
 * the single lookup is the property that makes a missing key detectable — a second
 * lookup path is a second place for a key to silently fall through to itself.
 *
 * The rider half is asserted not to collide with the core half: a duplicate key would
 * mean one of the two sets of copy was quietly unreachable.
 */
const collidingKeys = Object.keys(TELEGRAM_RIDER_MESSAGES)
  .filter((key) => Object.hasOwn(TELEGRAM_CORE_MESSAGES, key));
if (collidingKeys.length > 0) {
  throw new Error(`Telegram message key collision: ${collidingKeys.join(', ')}`);
}

export const TELEGRAM_MESSAGES = Object.freeze({
  ...TELEGRAM_CORE_MESSAGES,
  ...TELEGRAM_RIDER_MESSAGES,
});

/** `{name}` placeholders. Braces are not Telegram Markdown, so no escaping conflict. */
const PLACEHOLDER_PATTERN = /\{(\w+)\}/gu;

/**
 * Substitutes `{key}` placeholders from `variables`.
 *
 * An unknown placeholder is left verbatim rather than replaced with `undefined`.
 * `{DATE}` surviving into a message is visibly a bug in the message; "undefined"
 * next to a date label reads to a rider as data the system genuinely lacks.
 */
function interpolate(template, variables) {
  if (!variables) return template;
  return template.replace(PLACEHOLDER_PATTERN, (match, key) => (
    Object.hasOwn(variables, key) && variables[key] !== null && variables[key] !== undefined
      ? String(variables[key])
      : match
  ));
}

/**
 * Translates one key.
 *
 * A missing key returns the key itself. That is deliberate over throwing: this runs
 * in the reply path, and a key added to a handler but not to the catalog should
 * surface as a visibly wrong message in a test or a staging chat, not as a bot that
 * stops answering. A missing translation for an EXISTING key falls back to Arabic
 * rather than to the key, since Arabic is the primary catalog language.
 */
export function telegramT(locale, key, variables) {
  const entry = TELEGRAM_MESSAGES[key];
  if (!entry) return key;
  const resolved = normalizeTelegramLocale(locale) ?? TELEGRAM_DEFAULT_LOCALE;
  return interpolate(entry[resolved] ?? entry[TELEGRAM_DEFAULT_LOCALE] ?? key, variables);
}

/**
 * Renders a label for a group, honouring its language mode.
 *
 * In bilingual mode the two languages are joined with ` | ` on one line — the §30
 * format (`⚠️ تنبيه إقامة | Residency Alert`). Two labels rather than two whole
 * messages, so a bilingual alert stays one readable block instead of the same alert
 * printed twice.
 *
 * The Arabic side comes first because the group reads right-to-left by default.
 */
export function telegramGroupT(groupLanguageMode, key, variables) {
  const locales = groupLocalesForMode(groupLanguageMode);
  const rendered = locales.map((locale) => telegramT(locale, key, variables));
  // A key missing from the catalog renders identically in both locales; printing
  // `key | key` would be noise on top of an already-visible defect.
  const unique = [...new Set(rendered)];
  return unique.join(' | ');
}

/**
 * One bilingual `label: value` line for a group message.
 *
 * Keeps the §30 shape in one place: `📅 الانتهاء | Expiry: 28/08/2026`. Formatting
 * the value is the caller's job — dates, currencies and day counts have their own
 * existing helpers and this module does not duplicate them.
 */
export function telegramGroupLine(groupLanguageMode, { icon, labelKey, value }) {
  const label = telegramGroupT(groupLanguageMode, labelKey);
  const prefix = icon ? `${icon} ` : '';
  return `${prefix}${label}: ${value}`;
}

/** Every catalog key. Lets a test assert both locales are populated everywhere. */
export function telegramMessageKeys() {
  return Object.keys(TELEGRAM_MESSAGES);
}
