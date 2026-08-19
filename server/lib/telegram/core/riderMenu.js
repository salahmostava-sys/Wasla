/**
 * The one declaration of what the Rider Bot can do.
 *
 * ── The problem this solves ─────────────────────────────────────────────────
 *
 * A Telegram reply keyboard sends back the BUTTON'S TEXT, not an id. So the moment a
 * button label is translated, the handler that recognised the Arabic label stops
 * recognising the button — and the rider who switched to English gets the fallback
 * branch for every tap. Two things follow from that, and both are structural:
 *
 *   1. Rendering a keyboard and recognising a tap must come from ONE table. Two tables
 *      drift the first time a label is reworded, and the symptom is a dead button.
 *   2. Recognition must accept EVERY locale's label, not just the current rider's. The
 *      keyboard is drawn once and then lives in the rider's chat: a rider whose locale
 *      changes — office edits `preferred_language`, or they switch their Telegram app
 *      language — still has the OLD keyboard on screen, and its buttons have to keep
 *      working. Matching only the current locale would break exactly the riders whose
 *      language just changed.
 *
 * Hence `RIDER_MENU_ACTIONS` below: label keys per action, keyboards derived per
 * locale, and `matchRiderMenuAction()` matching against all locales at once.
 *
 * ── What is NOT translated ─────────────────────────────────────────────────
 *
 * Commands (`/orders`, `/iban`) stay ASCII in every locale. They are an addressing
 * scheme, not copy: a rider who learned `/orders` must not lose it by switching
 * language, deep links embed them, and Telegram's own BotFather command list is
 * lower-case-ASCII-only by specification. Only each command's DESCRIPTION is localized.
 *
 * Callback data is likewise never translated — see the note on `violation_ack:` in
 * telegramRiderSelfService.js. Only visible text is a translation target.
 */

import { TELEGRAM_LOCALES } from './locale.js';
import { telegramT } from './i18n.js';

/**
 * Every rider menu action, in keyboard order.
 *
 * `action` is the internal identifier the handlers switch on — it never appears on
 * screen and is never localized. `labelKey` is the catalog key for the visible text.
 * `command` is the slash command that reaches the same action, or null where the
 * action is only reachable by button.
 *
 * The list was previously limited to actions that already existed in this repository —
 * T3 adds the profile/request-update/my-requests surface and its 7 commands
 * (name/phone/language change, and the 4 document renewal slots), following the exact
 * same stateless single-message pattern as `/iban` and `/fault`.
 */
export const RIDER_MENU_ACTIONS = Object.freeze([
  { action: 'check_in', labelKey: 'rider.menu.check_in', command: 'checkin' },
  { action: 'check_out', labelKey: 'rider.menu.check_out', command: 'checkout' },
  { action: 'orders_latest', labelKey: 'rider.menu.orders_latest', command: 'orders' },
  { action: 'orders_month', labelKey: 'rider.menu.orders_month', command: 'month' },
  { action: 'orders_target', labelKey: 'rider.menu.orders_target', command: 'target' },
  { action: 'orders_date', labelKey: 'rider.menu.orders_date', command: null },
  { action: 'attendance', labelKey: 'rider.menu.attendance', command: 'attendance' },
  { action: 'attendance_fix', labelKey: 'rider.menu.attendance_fix', command: 'attendance_fix' },
  { action: 'vehicle', labelKey: 'rider.menu.vehicle', command: 'vehicle' },
  { action: 'fault', labelKey: 'rider.menu.fault', command: 'fault' },
  { action: 'documents', labelKey: 'rider.menu.documents', command: 'documents' },
  { action: 'violations', labelKey: 'rider.menu.violations', command: 'violations' },
  { action: 'performance', labelKey: 'rider.menu.performance', command: 'performance' },
  { action: 'review', labelKey: 'rider.menu.review', command: 'review' },
  { action: 'ranking', labelKey: 'rider.menu.ranking', command: 'ranking' },
  { action: 'iban', labelKey: 'rider.menu.iban', command: 'iban' },
  { action: 'profile', labelKey: 'rider.menu.profile', command: 'profile' },
  { action: 'request_update', labelKey: 'rider.menu.request_update', command: 'requestupdate' },
  { action: 'my_requests', labelKey: 'rider.menu.my_requests', command: 'myrequests' },
  // Reachable only by slash command, not a keyboard button (absent from
  // RIDER_KEYBOARD_LAYOUT below) — a rider gets to these from the /profile or
  // /requestupdate help text. Each still needs a real labelKey: the shared
  // label→action index is built once at module load over every entry here.
  { action: 'name_change', labelKey: 'rider.menu.name_change', command: 'name' },
  { action: 'phone_change', labelKey: 'rider.menu.phone_change', command: 'phone' },
  { action: 'language_change', labelKey: 'rider.menu.language_change', command: 'language' },
  // Not /id: that literal is already claimed by the pre-existing "show me this
  // chat's ID" debug utility in telegramWebhook.js (/id, /chatid, /myid all
  // intercept unconditionally, before rider self-service ever runs).
  { action: 'document_update_id', labelKey: 'rider.menu.document_update_id', command: 'idphoto' },
  { action: 'document_update_iqama', labelKey: 'rider.menu.document_update_iqama', command: 'iqama' },
  { action: 'document_update_license', labelKey: 'rider.menu.document_update_license', command: 'license' },
  { action: 'document_update_personal', labelKey: 'rider.menu.document_update_personal', command: 'personalphoto' },
]);

/**
 * How the reply keyboard is laid out, as rows of action ids.
 *
 * Two per row: Telegram sizes reply-keyboard buttons to the row, and these labels
 * carry an emoji plus two or three words, which at three-per-row truncates on a
 * 320px-wide phone — the device most riders actually hold.
 *
 * Check-in and check-out lead because they are the daily actions; everything else is
 * consulted occasionally.
 */
const RIDER_KEYBOARD_LAYOUT = Object.freeze([
  ['check_in', 'check_out'],
  ['orders_latest', 'orders_month'],
  ['orders_target', 'performance'],
  ['vehicle', 'attendance'],
  ['documents', 'violations'],
  ['review', 'ranking'],
  ['fault', 'iban'],
  ['attendance_fix', 'orders_date'],
  ['profile', 'request_update'],
  ['my_requests'],
]);

const ACTION_BY_ID = new Map(RIDER_MENU_ACTIONS.map((entry) => [entry.action, entry]));

/** The declaration for one action id, or null. */
export function riderMenuAction(actionId) {
  return ACTION_BY_ID.get(actionId) ?? null;
}

/** One action's visible label in one locale. */
export function riderMenuLabel(actionId, locale) {
  const entry = ACTION_BY_ID.get(actionId);
  return entry ? telegramT(locale, entry.labelKey) : '';
}

/**
 * The rider reply keyboard, localized.
 *
 * `is_persistent` keeps it on screen rather than collapsing after one tap, which is
 * how the current bot behaves and what riders are used to.
 */
export function riderKeyboard(locale) {
  return {
    keyboard: RIDER_KEYBOARD_LAYOUT.map(
      (row) => row.map((actionId) => ({ text: riderMenuLabel(actionId, locale) })),
    ),
    resize_keyboard: true,
    is_persistent: true,
    one_time_keyboard: false,
  };
}

/**
 * Label → action, across every locale.
 *
 * Built once at module load. A Map rather than a scan because it is consulted on every
 * inbound rider message, and because building it eagerly means a label collision
 * between two locales is a startup-time fact rather than a runtime coin-flip: the
 * check below throws, so two actions can never share a label.
 */
const ACTION_BY_LABEL = (() => {
  const index = new Map();
  for (const entry of RIDER_MENU_ACTIONS) {
    for (const locale of TELEGRAM_LOCALES) {
      const label = telegramT(locale, entry.labelKey).trim();
      // A label that is still its own key means the catalog is missing an entry.
      // Indexing it would make one missing translation shadow a real button.
      if (label === '' || label === entry.labelKey) continue;
      const existing = index.get(label);
      if (existing !== undefined && existing !== entry.action) {
        throw new Error(
          `Rider menu label collision: "${label}" maps to both ${existing} and ${entry.action}`,
        );
      }
      index.set(label, entry.action);
    }
  }
  return index;
})();

/**
 * The action a rider's message text names, or null.
 *
 * Locale-agnostic by construction: an Arabic label and its English twin both resolve,
 * so a rider holding a keyboard drawn in their previous language is not stranded.
 *
 * Matched on the exact trimmed text. Substring matching was considered and rejected —
 * a rider typing free text that happens to contain a label word would be silently
 * routed into a menu action instead of reaching the fallback.
 */
export function matchRiderMenuAction(text) {
  if (typeof text !== 'string') return null;
  return ACTION_BY_LABEL.get(text.trim()) ?? null;
}

/** Every label the bot recognises, in every locale. Exists so tests can enumerate it. */
export function riderMenuLabels() {
  return [...ACTION_BY_LABEL.keys()];
}

/**
 * The actions that actually have a keyboard button, in keyboard order.
 *
 * Distinct from `RIDER_MENU_ACTIONS` itself: that list also carries T3's 7
 * command-only actions (`/name`, `/iqama`, …), which exist so their labels join
 * the shared label→action index but were deliberately never added to
 * `RIDER_KEYBOARD_LAYOUT` — a rider reaches them by typing the command, not by
 * tapping a button. Anything that summarises "what's on your keyboard" (the
 * welcome menu text) must enumerate THIS list, not the full action table, or a
 * command-only action would print as a bullet point for a button that does not
 * exist.
 */
export function riderMenuVisibleActions() {
  return RIDER_KEYBOARD_LAYOUT.flat().map((actionId) => ACTION_BY_ID.get(actionId));
}

/**
 * The command list to register with Telegram, localized.
 *
 * Commands keep their ASCII names; only the descriptions are translated. `start` and
 * `menu` are prepended because they are Telegram conventions rather than menu actions,
 * and Telegram caps a description at 256 characters — well clear of anything here.
 */
export function riderCommands(locale) {
  return [
    { command: 'start', description: telegramT(locale, 'rider.command.start') },
    { command: 'menu', description: telegramT(locale, 'rider.command.menu') },
    ...RIDER_MENU_ACTIONS
      .filter((entry) => entry.command !== null)
      .map((entry) => ({
        command: entry.command,
        description: telegramT(locale, `rider.command.${entry.command}`),
      })),
  ];
}

/** The command names the bot answers. ASCII, locale-independent, asserted by tests. */
export function riderCommandNames() {
  return riderCommands('ar').map((entry) => entry.command);
}
