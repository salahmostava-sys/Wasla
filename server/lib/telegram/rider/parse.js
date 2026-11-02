/** Rider self-service message parsing: a Telegram message in, an action descriptor out. Locale-free by design. */

import { matchRiderMenuAction, riderCommands, riderKeyboard } from '../core/riderMenu.js';

/**
 * The rider keyboard and command list, per locale.
 *
 * Thin re-exports so callers keep importing rider surfaces from the rider module while
 * the single declaration lives in `telegram/core/riderMenu.js`. They take a locale
 * because a reply keyboard is drawn once into the rider's chat: it has to be drawn in
 * their language, and recognising a tap has to keep working when that language changes.
 */
export const riderSelfServiceKeyboard = (locale) => riderKeyboard(locale);

export const riderSelfServiceCommands = (locale) => riderCommands(locale);

const SAUDI_IBAN_PATTERN = /^SA\d{22}$/u;

const PHONE_PATTERN = /^\+?[0-9]{7,15}$/u;

const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/u;

const MAX_DOCUMENT_FILE_SIZE = 8 * 1024 * 1024;

const ALLOWED_DOCUMENT_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

function commandName(text) {
  return text.trim().split(/\s+/u)[0]?.split('@')[0]?.toLowerCase() ?? '';
}

export function isRealIsoDate(isoDate) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u.test(isoDate)) return false;
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === isoDate;
}

/**
 * The menu action a message names, from its button text OR its slash command.
 *
 * Both paths land on the same action id. The button path goes through
 * `matchRiderMenuAction`, which knows every locale's labels, so a rider tapping a
 * keyboard drawn in their previous language is still understood.
 */
function menuActionFor(text, command) {
  return matchRiderMenuAction(text)
    ?? (command.startsWith('/') ? commandToAction(command.slice(1)) : null);
}

/** Slash command → action id. Commands are ASCII and locale-independent. */
const ACTION_BY_COMMAND = {
  checkin: 'check_in',
  checkout: 'check_out',
  vehicle: 'vehicle',
  attendance: 'attendance',
  documents: 'documents',
  violations: 'violations',
  performance: 'performance',
  review: 'review',
  ranking: 'ranking',
  fault: 'fault',
  attendance_fix: 'attendance_fix',
  iban: 'iban',
  profile: 'profile',
  requestupdate: 'request_update',
  myrequests: 'my_requests',
  name: 'name_change',
  phone: 'phone_change',
  language: 'language_change',
  idphoto: 'document_update_id',
  iqama: 'document_update_iqama',
  license: 'document_update_license',
  personalphoto: 'document_update_personal',
};

function commandToAction(bareCommand) {
  return ACTION_BY_COMMAND[bareCommand] ?? null;
}

/** Read-only lookups: the action id and the reply kind are the same word. */
const READ_ONLY_ACTIONS = new Set([
  'vehicle', 'attendance', 'documents', 'violations', 'performance', 'review', 'ranking',
  'profile', 'request_update', 'my_requests',
]);

function readOnlyAction(menuAction) {
  return READ_ONLY_ACTIONS.has(menuAction) ? { kind: menuAction } : null;
}

function faultAction(message, text, command, menuAction) {
  if (menuAction !== 'fault') return null;
  if (command !== '/fault') return { kind: 'fault_help' };
  const description = text.replace(/^\/fault(?:@\w+)?/iu, '').trim();
  const photoFileId = message?.photo?.at(-1)?.file_id ?? null;
  if (!photoFileId || description.length < 3) return { kind: 'fault_help' };
  return { kind: 'fault_submit', description: description.slice(0, 1000), photoFileId };
}

function attendanceCorrectionAction(text, command, menuAction) {
  if (menuAction !== 'attendance_fix') return null;
  if (command !== '/attendance_fix') return { kind: 'attendance_fix_help' };
  const match = /^\/attendance_fix(?:@\w+)?\s+(\d{4}-\d{2}-\d{2})\s+(.+)$/iu.exec(text);
  if (!match || !isRealIsoDate(match[1]) || match[2].trim().length < 3) return { kind: 'attendance_fix_help' };
  return {
    kind: 'attendance_fix_submit',
    requestedDate: match[1],
    description: match[2].trim().slice(0, 1000),
  };
}

function ibanAction(text, command, menuAction) {
  if (menuAction !== 'iban') return null;
  if (command !== '/iban') return { kind: 'iban_help' };
  const rawIban = text.replace(/^\/iban(?:@\w+)?/iu, '').trim().replace(/\s+/gu, '').toUpperCase();
  if (!SAUDI_IBAN_PATTERN.test(rawIban)) return { kind: 'iban_help' };
  return { kind: 'iban_submit', newIban: rawIban };
}

/**
 * T3 profile-field requests: `/name`, `/phone`, `/language`.
 *
 * Same shape as `/iban` above — stateless, single message, the value carried in
 * the command's own text. No conversation-state mechanism exists in this bot and
 * none is added here.
 */
function nameChangeAction(text, command, menuAction) {
  if (menuAction !== 'name_change') return null;
  if (command !== '/name') return { kind: 'name_change_help' };
  const proposedName = text.replace(/^\/name(?:@\w+)?/iu, '').trim().replace(/\s+/gu, ' ');
  if (
    proposedName.length < 2
    || proposedName.length > 120
    || CONTROL_CHAR_PATTERN.test(proposedName)
  ) {
    return { kind: 'name_change_help' };
  }
  return { kind: 'name_change_submit', proposedName };
}

function phoneChangeAction(text, command, menuAction) {
  if (menuAction !== 'phone_change') return null;
  if (command !== '/phone') return { kind: 'phone_change_help' };
  const proposedPhone = text.replace(/^\/phone(?:@\w+)?/iu, '').trim().replace(/\s+/gu, '');
  if (!PHONE_PATTERN.test(proposedPhone)) return { kind: 'phone_change_help' };
  return { kind: 'phone_change_submit', proposedPhone };
}

function languageChangeAction(text, command, menuAction) {
  if (menuAction !== 'language_change') return null;
  if (command !== '/language') return { kind: 'language_change_help' };
  const proposedLanguage = text.replace(/^\/language(?:@\w+)?/iu, '').trim().toLowerCase();
  if (proposedLanguage !== 'ar' && proposedLanguage !== 'en') return { kind: 'language_change_help' };
  return { kind: 'language_change_submit', proposedLanguage };
}

/** Which command reaches each document-renewal slot, and the label used in its copy. */
export const DOCUMENT_SLOT_META = {
  document_update_id: { command: '/idphoto', labelKey: 'rider.doc.id_document', adminTitleAr: '🪪 طلب تحديث صورة الهوية' },
  document_update_iqama: { command: '/iqama', labelKey: 'rider.doc.residency', adminTitleAr: '🛂 طلب تحديث صورة الإقامة' },
  document_update_license: { command: '/license', labelKey: 'rider.doc.license', adminTitleAr: '🚙 طلب تحديث رخصة القيادة' },
  document_update_personal: { command: '/personalphoto', labelKey: 'rider.doc.personal', adminTitleAr: '🖼️ طلب تحديث الصورة الشخصية' },
};

/**
 * The 4 document-renewal slots (`/id`, `/iqama`, `/license`, `/personalphoto`).
 *
 * Mirrors `/fault`'s caption+photo parsing, extended to also accept a Telegram
 * "document" message so a PDF licence scan is not forced through photo
 * compression. MIME/size are checked from Telegram's own metadata, never from
 * the file extension alone.
 */
function documentUpdateAction(message, command, menuAction) {
  const meta = DOCUMENT_SLOT_META[menuAction];
  if (!meta) return null;
  const helpKind = `${menuAction}_help`;
  if (command !== meta.command) return { kind: helpKind };

  const photo = message?.photo?.at(-1) ?? null;
  if (photo) {
    if (photo.file_size && photo.file_size > MAX_DOCUMENT_FILE_SIZE) return { kind: helpKind };
    return { kind: `${menuAction}_submit`, fileId: photo.file_id, mimeType: 'image/jpeg', fileSize: photo.file_size ?? null };
  }

  const document = message?.document ?? null;
  if (document) {
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(document.mime_type)) return { kind: helpKind };
    if (document.file_size && document.file_size > MAX_DOCUMENT_FILE_SIZE) return { kind: helpKind };
    return { kind: `${menuAction}_submit`, fileId: document.file_id, mimeType: document.mime_type, fileSize: document.file_size ?? null };
  }

  return { kind: helpKind };
}

/**
 * Check-in, which is the one action a rider can trigger without naming it.
 *
 * A bare photo with no caption is a check-in: that is how riders actually use the bot,
 * and it predates T2b. `/fault` is excluded because a fault report is also a photo, and
 * the free-text `حضور|check` match is kept for the same reason it existed before —
 * riders type it.
 *
 * `description` is the rider's own words or null; the default text is resolved by the
 * submit function, which is the only place that knows the locale. The parser stays
 * locale-free on purpose — what a rider MEANT must not depend on their language.
 */
function checkInAction(message, text, command, menuAction) {
  const photoFileId = message?.photo?.at(-1)?.file_id ?? null;
  const isCheckInLabel = menuAction === 'check_in';
  const isPhotoCheckIn = photoFileId && (command !== '/fault')
    && (isCheckInLabel || /حضور|check/iu.test(text) || !text);

  if (isPhotoCheckIn) {
    const typed = text.replace(/^\/checkin(?:@\w+)?/iu, '').trim();
    return {
      kind: 'check_in_submit',
      photoFileId,
      description: typed ? typed.slice(0, 1000) : null,
      descriptionKey: 'rider.check_in.photo_description',
    };
  }

  if (isCheckInLabel) return { kind: 'check_in_prompt' };
  return null;
}

function checkOutAction(text, command, menuAction) {
  if (menuAction !== 'check_out') return null;
  const typed = command === '/checkout'
    ? text.replace(/^\/checkout(?:@\w+)?/iu, '').trim()
    : '';
  return {
    kind: 'check_out_submit',
    description: typed ? typed.slice(0, 1000) : null,
    descriptionKey: 'rider.check_out.description',
  };
}

export function parseRiderSelfServiceAction(message) {
  const text = (message?.text ?? message?.caption ?? '').trim();
  const command = commandName(text);
  const menuAction = menuActionFor(text, command);
  return checkInAction(message, text, command, menuAction)
    ?? checkOutAction(text, command, menuAction)
    ?? readOnlyAction(menuAction)
    ?? faultAction(message, text, command, menuAction)
    ?? attendanceCorrectionAction(text, command, menuAction)
    ?? ibanAction(text, command, menuAction)
    ?? nameChangeAction(text, command, menuAction)
    ?? phoneChangeAction(text, command, menuAction)
    ?? languageChangeAction(text, command, menuAction)
    ?? documentUpdateAction(message, command, menuAction);
}

/**
 * The instant the rider actually sent the message.
 *
 * Telegram's `date` is Unix epoch SECONDS and is an absolute instant, so it needs
 * no timezone assumption here — only multiplication. Rendering it as a Riyadh
 * wall-clock time is done once, in SQL, by resolve_telegram_rider_request.
 *
 * Falls back to now() when a message carries no date (callback-originated flows),
 * which is the same value the column would have defaulted to anyway.
 */
export function telegramMessageInstant(message, fallback = new Date()) {
  const epochSeconds = Number(message?.date);
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) return fallback.toISOString();
  return new Date(epochSeconds * 1000).toISOString();
}
