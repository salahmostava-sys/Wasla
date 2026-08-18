/**
 * Rider self-service: queries, request submission, and the rider-facing copy.
 *
 * ── What T2b changed here, and what it deliberately did not ─────────────────
 *
 * Every rider-visible string moved out of this file and into the server-side Telegram
 * catalog, so the bot answers in the rider's own language. Nothing else moved: every
 * query, every filter, every arithmetic expression and every stored column value is
 * unchanged, because a locale must decide how a figure is PRINTED and never which rows
 * were counted to produce it.
 *
 * Two boundaries are worth naming, since both look like omissions:
 *
 *  - The admin-group notifications below (`notifyIbanAdmin`, `notifyFaultAdmin`,
 *    `notifyCheckInAdmin`, `notifyCheckOutAdmin`, `notifyAttendanceCorrectionAdmin`)
 *    stay in Arabic. They are not rider-visible: they are the operations group's copy,
 *    and that surface has its own `group_language_mode` and its own phase. Rendering
 *    them in the RIDER's language would mean the operations group's language followed
 *    whichever rider happened to submit last.
 *
 *  - Values that come out of the database as data — maintenance `type` and `status`,
 *    platform names, supervisor notes — are printed as stored. Only the labels around
 *    them are translated. Inventing a translation table for operational enum values
 *    would risk relabelling a status as something it is not.
 */

import { telegramT } from './telegram/core/i18n.js';
import { TELEGRAM_DEFAULT_LOCALE, resolveTelegramLocale } from './telegram/core/locale.js';
import {
  matchRiderMenuAction,
  riderCommands,
  riderKeyboard,
  riderMenuLabel,
} from './telegram/core/riderMenu.js';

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SAUDI_IBAN_PATTERN = /^SA\d{22}$/u;

/** Attendance status → catalog key. An unlisted status prints as stored. */
const ATTENDANCE_STATUS_KEYS = {
  present: 'rider.attendance.status.present',
  absent: 'rider.attendance.status.absent',
  leave: 'rider.attendance.status.leave',
  sick: 'rider.attendance.status.sick',
  late: 'rider.attendance.status.late',
};

/** Deduction approval status → catalog key. An unlisted status prints as stored. */
const VIOLATION_STATUS_KEYS = {
  pending: 'rider.violations.status.pending',
  approved: 'rider.violations.status.approved',
  rejected: 'rider.violations.status.rejected',
};

/**
 * Translates a stored enum for display, or returns it unchanged.
 *
 * Passing an unknown value through is the point: a status the office added yesterday
 * should read as itself rather than as a blank or as the key, and the rider still sees
 * something true.
 */
function translateStoredValue(locale, keys, storedValue) {
  const key = keys[storedValue];
  return key ? telegramT(locale, key) : String(storedValue ?? '');
}

function throwIfError(queryResponse) {
  if (queryResponse.error) throw new Error(queryResponse.error.message);
  return queryResponse.data;
}

function commandName(text) {
  return text.trim().split(/\s+/u)[0]?.split('@')[0]?.toLowerCase() ?? '';
}

function isRealIsoDate(isoDate) {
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
};

function commandToAction(bareCommand) {
  return ACTION_BY_COMMAND[bareCommand] ?? null;
}

/** Read-only lookups: the action id and the reply kind are the same word. */
const READ_ONLY_ACTIONS = new Set([
  'vehicle', 'attendance', 'documents', 'violations', 'performance', 'review', 'ranking',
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
    ?? ibanAction(text, command, menuAction);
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

export function riyadhDate(now = new Date()) {
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const datePart = (type) => dateParts.find((token) => token.type === type)?.value;
  return `${datePart('year')}-${datePart('month')}-${datePart('day')}`;
}

function addDays(isoDate, days) {
  const shiftedDate = new Date(`${isoDate}T12:00:00.000Z`);
  shiftedDate.setUTCDate(shiftedDate.getUTCDate() + days);
  return shiftedDate.toISOString().slice(0, 10);
}

const formatNumber = (quantity, digits = 0) => Number(quantity ?? 0).toLocaleString('en-US', {
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
});
const formatDate = (isoDate, locale) => (isoDate
  ? isoDate.split('-').reverse().join('-')
  : telegramT(locale, 'rider.value.not_recorded'));

function daysUntil(isoDate, today) {
  return Math.round((Date.parse(`${isoDate}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / 86_400_000);
}

/**
 * One document-expiry line.
 *
 * `labelKey` rather than a label, so the caller names the document and this function
 * renders it — that keeps the four shapes (unknown / expired / today / remaining) in one
 * place instead of duplicated per document. The 30-day amber threshold is a business
 * rule and is unchanged.
 */
function expiryLine(labelKey, isoDate, today, locale) {
  const label = telegramT(locale, labelKey);
  if (!isoDate) return telegramT(locale, 'rider.expiry.unknown', { label });
  const remaining = daysUntil(isoDate, today);
  const date = formatDate(isoDate, locale);
  if (remaining < 0) {
    return telegramT(locale, 'rider.expiry.expired', {
      label, date, days: formatNumber(Math.abs(remaining)),
    });
  }
  if (remaining === 0) return telegramT(locale, 'rider.expiry.today', { label, date });
  return telegramT(locale, 'rider.expiry.remaining', {
    label, date, days: formatNumber(remaining), marker: remaining <= 30 ? '🟠' : '🟢',
  });
}

export async function readCurrentVehicle(adminClient, employeeId) {
  const assignmentResponse = await adminClient
    .from('vehicle_assignments')
    .select('vehicle_id, start_date, vehicles(id, plate_number, plate_number_en, type, brand, model, year, status, insurance_expiry, registration_expiry, authorization_expiry)')
    .eq('employee_id', employeeId)
    .is('returned_at', null)
    .is('end_date', null)
    .order('start_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return throwIfError(assignmentResponse) ?? null;
}

async function readLastMaintenance(adminClient, vehicleId) {
  const maintenanceResponse = await adminClient
    .from('maintenance_logs')
    .select('maintenance_date, type, status, notes, odometer_reading')
    .eq('vehicle_id', vehicleId)
    .order('maintenance_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  return throwIfError(maintenanceResponse) ?? null;
}

function maintenanceSummary(maintenance, locale) {
  if (!maintenance) return telegramT(locale, 'rider.vehicle.maintenance_none');
  // `type` and `status` are printed as stored — they are operational data, not copy.
  return [
    telegramT(locale, 'rider.vehicle.maintenance_last', {
      date: formatDate(maintenance.maintenance_date, locale),
    }),
    telegramT(locale, 'rider.vehicle.maintenance_detail', {
      type: maintenance.type, status: maintenance.status,
    }),
  ].join('\n');
}

async function vehicleReply(adminClient, employeeId, today, locale) {
  const assignment = await readCurrentVehicle(adminClient, employeeId);
  const vehicle = assignment?.vehicles;
  if (!vehicle) return telegramT(locale, 'rider.vehicle.none');
  const maintenance = await readLastMaintenance(adminClient, vehicle.id);
  const vehicleName = [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ') || vehicle.type;
  return [
    telegramT(locale, 'rider.vehicle.title'),
    telegramT(locale, 'rider.vehicle.plate', { plate: vehicle.plate_number_en || vehicle.plate_number }),
    telegramT(locale, 'rider.vehicle.name', { vehicle: vehicleName }),
    telegramT(locale, 'rider.vehicle.received_on', { date: formatDate(assignment.start_date, locale) }),
    '', maintenanceSummary(maintenance, locale), '',
    expiryLine('rider.doc.vehicle_registration', vehicle.registration_expiry, today, locale),
    expiryLine('rider.doc.vehicle_insurance', vehicle.insurance_expiry, today, locale),
    expiryLine('rider.doc.vehicle_authorization', vehicle.authorization_expiry, today, locale),
    // Names the button in the rider's own language, so the instruction matches the
    // keyboard actually on their screen.
    '', telegramT(locale, 'rider.vehicle.fault_hint', { label: riderMenuLabel('fault', locale) }),
  ].join('\n');
}

async function attendanceRows(adminClient, employeeId, today) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const attendanceResponse = await adminClient
    .from('attendance')
    .select('date, status, check_in, check_out, late, early_leave')
    .eq('employee_id', employeeId)
    .gte('date', monthStart)
    .lte('date', today)
    .order('date', { ascending: true });
  return throwIfError(attendanceResponse) ?? [];
}

function attendanceMonthSummary(rows, locale) {
  const count = (status) => rows.filter((row) => row.status === status).length;
  const lateCount = rows.filter((row) => row.status === 'late' || row.late === true).length;
  return [
    telegramT(locale, 'rider.attendance.month_present', {
      present: formatNumber(count('present')), late: formatNumber(lateCount),
    }),
    telegramT(locale, 'rider.attendance.month_absent', {
      absent: formatNumber(count('absent')),
      leave: formatNumber(count('leave') + count('sick')),
    }),
  ];
}

function todayAttendanceLines(current, locale) {
  if (!current) return [telegramT(locale, 'rider.attendance.no_record')];
  const notRecorded = telegramT(locale, 'rider.value.not_recorded');
  return [
    telegramT(locale, 'rider.attendance.state', {
      status: translateStoredValue(locale, ATTENDANCE_STATUS_KEYS, current.status),
    }),
    telegramT(locale, 'rider.attendance.times', {
      checkIn: current.check_in ?? notRecorded,
      checkOut: current.check_out ?? notRecorded,
    }),
  ];
}

async function attendanceReply(adminClient, employeeId, today, locale) {
  const rows = await attendanceRows(adminClient, employeeId, today);
  const current = rows.find((row) => row.date === today);
  return [
    telegramT(locale, 'rider.attendance.title', { date: formatDate(today, locale) }),
    ...todayAttendanceLines(current, locale),
    '', telegramT(locale, 'rider.attendance.month_title', { month: today.slice(0, 7) }),
    ...attendanceMonthSummary(rows, locale),
    '', telegramT(locale, 'rider.attendance.fix_hint'),
  ].join('\n');
}

async function employeeDocumentDates(adminClient, employeeId) {
  const employeeResponse = await adminClient
    .from('employees')
    .select('residency_expiry, license_expiry, health_insurance_expiry')
    .eq('id', employeeId)
    .maybeSingle();
  return throwIfError(employeeResponse) ?? {};
}

function vehicleDocumentLines(vehicle, today, locale) {
  if (!vehicle) return [];
  return [
    '', telegramT(locale, 'rider.documents.vehicle_title', {
      plate: vehicle.plate_number_en || vehicle.plate_number,
    }),
    expiryLine('rider.doc.vehicle_registration', vehicle.registration_expiry, today, locale),
    expiryLine('rider.doc.vehicle_insurance', vehicle.insurance_expiry, today, locale),
    expiryLine('rider.doc.vehicle_authorization', vehicle.authorization_expiry, today, locale),
  ];
}

async function documentsReply(adminClient, employeeId, today, locale) {
  const [employee, assignment] = await Promise.all([
    employeeDocumentDates(adminClient, employeeId),
    readCurrentVehicle(adminClient, employeeId),
  ]);
  const vehicle = assignment?.vehicles;
  // Read-only. Renewal upload is T3, and no document mapping is touched here.
  return [
    telegramT(locale, 'rider.documents.title'),
    expiryLine('rider.doc.residency', employee.residency_expiry, today, locale),
    expiryLine('rider.doc.license', employee.license_expiry, today, locale),
    expiryLine('rider.doc.health_insurance', employee.health_insurance_expiry, today, locale),
    ...vehicleDocumentLines(vehicle, today, locale),
  ].join('\n');
}

async function readViolations(adminClient, employeeId) {
  const violationsResponse = await adminClient
    .from('external_deductions')
    .select('id, amount, incident_date, apply_month, approval_status, note, created_at')
    .eq('employee_id', employeeId)
    .eq('type', 'fine')
    .order('created_at', { ascending: false })
    .limit(10);
  return throwIfError(violationsResponse) ?? [];
}

async function acknowledgedViolations(adminClient, employeeId, violationIds) {
  const acknowledgementsResponse = await adminClient
    .from('telegram_violation_acknowledgements')
    .select('violation_id')
    .eq('employee_id', employeeId)
    .in('violation_id', violationIds);
  return new Set((throwIfError(acknowledgementsResponse) ?? []).map(({ violation_id: id }) => id));
}

function violationPresentation(violations, acknowledged, locale) {
  const lines = [telegramT(locale, 'rider.violations.title')];
  const currency = telegramT(locale, 'rider.value.currency_sar');
  const buttons = [];
  violations.forEach((violation, index) => {
    const seen = acknowledged.has(violation.id);
    lines.push('', telegramT(locale, 'rider.violations.entry', {
      index: index + 1,
      amount: formatNumber(violation.amount, 2),
      currency,
      date: formatDate(violation.incident_date, locale),
    }));
    lines.push(telegramT(locale, 'rider.violations.state', {
      status: translateStoredValue(locale, VIOLATION_STATUS_KEYS, violation.approval_status),
    }));
    // The note is operator-written free text. Printed as stored, and safe to print
    // because rider replies carry no parse_mode — there is no markup to break out of.
    if (violation.note) {
      lines.push(telegramT(locale, 'rider.violations.detail', { note: violation.note.slice(0, 250) }));
    }
    lines.push(telegramT(locale, seen ? 'rider.violations.seen' : 'rider.violations.unseen'));
    if (!seen) {
      buttons.push([{
        // Label translated, callback_data untouched: the id after the colon is what the
        // handler authorizes against, and translating it would break every button.
        text: telegramT(locale, 'rider.violations.ack_button', { index: index + 1 }),
        callback_data: `violation_ack:${violation.id}`,
      }]);
    }
  });
  return {
    text: lines.join('\n'),
    replyMarkup: buttons.length ? { inline_keyboard: buttons } : null,
  };
}

async function violationReply(adminClient, employeeId, locale) {
  const violations = await readViolations(adminClient, employeeId);
  if (!violations.length) {
    return { text: telegramT(locale, 'rider.violations.none'), replyMarkup: null };
  }
  const violationIds = violations.map(({ id }) => id);
  const acknowledged = await acknowledgedViolations(adminClient, employeeId, violationIds);
  return violationPresentation(violations, acknowledged, locale);
}

async function latestPerformanceDate(adminClient, employeeId) {
  const latestOrderResponse = await adminClient
    .from('daily_orders')
    .select('date')
    .eq('employee_id', employeeId)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  return throwIfError(latestOrderResponse)?.date ?? null;
}

async function weeklyPerformanceDays(adminClient, employeeId, latestDate) {
  const weekStart = addDays(latestDate, -6);
  const dailyPerformanceResponse = await adminClient
    .from('v_rider_daily_performance')
    .select('date, total_orders')
    .eq('employee_id', employeeId)
    .gte('date', weekStart)
    .lte('date', latestDate)
    .order('date', { ascending: false });
  return throwIfError(dailyPerformanceResponse) ?? [];
}

async function targetPerformance(adminClient, employeeId, latestDate) {
  const targetResponse = await adminClient.rpc('rider_daily_notification_rows', {
    p_month_year: latestDate.slice(0, 7),
    p_date: latestDate,
    p_employee_ids: [employeeId],
  });
  return (throwIfError(targetResponse) ?? [])[0] ?? {};
}

function performanceAdvice(target, monthTotal, achievement, locale) {
  if (target <= 0) return telegramT(locale, 'rider.performance.advice_no_target');
  if (achievement < 50) return telegramT(locale, 'rider.performance.advice_low');
  if (achievement < 100) {
    return telegramT(locale, 'rider.performance.advice_close', {
      remaining: formatNumber(Math.max(target - monthTotal, 0)),
    });
  }
  return telegramT(locale, 'rider.performance.advice_achieved');
}

function performanceMetrics(days, report, locale) {
  const weeklyTotal = days.reduce((sum, row) => sum + Number(row.total_orders ?? 0), 0);
  const bestDays = [...days]
    .sort((a, b) => Number(b.total_orders) - Number(a.total_orders))
    .slice(0, 3)
    .map((row) => `${formatDate(row.date, locale)} (${formatNumber(row.total_orders)})`);
  const monthTotal = Number(report?.month_total ?? 0);
  const target = Number(report?.target_orders ?? 0);
  const achievement = target > 0 ? (monthTotal / target) * 100 : 0;
  return { weeklyAverage: weeklyTotal / 7, bestDays, monthTotal, target, achievement };
}

async function performanceReply(adminClient, employeeId, locale) {
  const latestDate = await latestPerformanceDate(adminClient, employeeId);
  if (!latestDate) return telegramT(locale, 'rider.performance.none');
  const [days, report] = await Promise.all([
    weeklyPerformanceDays(adminClient, employeeId, latestDate),
    targetPerformance(adminClient, employeeId, latestDate),
  ]);
  const metrics = performanceMetrics(days, report, locale);
  const advice = performanceAdvice(metrics.target, metrics.monthTotal, metrics.achievement, locale);
  const headline = metrics.target > 0
    ? telegramT(locale, 'rider.performance.achievement', {
      percent: formatNumber(metrics.achievement, 1),
      monthTotal: formatNumber(metrics.monthTotal),
      target: formatNumber(metrics.target),
    })
    : telegramT(locale, 'rider.performance.month_orders', {
      monthTotal: formatNumber(metrics.monthTotal),
    });
  return [
    telegramT(locale, 'rider.performance.title', { date: formatDate(latestDate, locale) }),
    headline,
    telegramT(locale, 'rider.performance.weekly_average', {
      average: formatNumber(metrics.weeklyAverage, 1),
    }),
    telegramT(locale, 'rider.performance.best_days', {
      days: metrics.bestDays.length
        ? metrics.bestDays.join(telegramT(locale, 'rider.value.list_separator'))
        : telegramT(locale, 'rider.value.none'),
    }),
    '', advice,
  ].join('\n');
}

const SCORE_BAR_FILLED = '⭐';
const SCORE_BAR_EMPTY = '☆';
function scoreBar(score) {
  return SCORE_BAR_FILLED.repeat(score) + SCORE_BAR_EMPTY.repeat(10 - score);
}

async function reviewReply(adminClient, employeeId, locale) {
  const reviewResponse = await adminClient
    .from('hr_performance_reviews')
    .select('month_year, attendance_score, performance_score, behavior_score, commitment_score, notes')
    .eq('employee_id', employeeId)
    .order('month_year', { ascending: false })
    .limit(1)
    .maybeSingle();
  const review = throwIfError(reviewResponse);
  if (!review) return telegramT(locale, 'rider.review.none');
  const avg = (review.attendance_score + review.performance_score + review.behavior_score + review.commitment_score) / 4;
  const scoreLine = (labelKey, score) => telegramT(locale, 'rider.review.score_line', {
    label: telegramT(locale, labelKey), bar: scoreBar(score), score,
  });
  const lines = [
    telegramT(locale, 'rider.review.title', { month: review.month_year }),
    '',
    scoreLine('rider.review.attendance', review.attendance_score),
    scoreLine('rider.review.performance', review.performance_score),
    scoreLine('rider.review.behavior', review.behavior_score),
    scoreLine('rider.review.commitment', review.commitment_score),
    '',
    telegramT(locale, 'rider.review.average', { average: formatNumber(avg, 1) }),
  ];
  // Supervisor free text, printed as written. Translating a human's note would be
  // inventing words they did not say.
  if (review.notes) {
    lines.push('', telegramT(locale, 'rider.review.notes_title'), review.notes.slice(0, 500));
  }
  return lines.join('\n');
}

async function rankingReply(adminClient, employeeId, today, locale) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const rankingResponse = await adminClient
    .from('v_rider_daily_performance')
    .select('employee_id, total_orders')
    .gte('date', monthStart)
    .lte('date', today);
  const rows = throwIfError(rankingResponse) ?? [];
  const totals = new Map();
  for (const row of rows) {
    totals.set(row.employee_id, (totals.get(row.employee_id) ?? 0) + Number(row.total_orders ?? 0));
  }
  const sorted = [...totals.entries()].sort(([, a], [, b]) => b - a);
  const rankIndex = sorted.findIndex(([id]) => id === employeeId);
  if (rankIndex === -1) return telegramT(locale, 'rider.ranking.none');
  const rank = rankIndex + 1;
  const total = sorted.length;
  const myTotal = totals.get(employeeId) ?? 0;
  const RANK_MEDALS = ['🥇', '🥈', '🥉'];
  const myMedal = RANK_MEDALS[rankIndex] ?? '📊';
  const topThree = sorted.slice(0, 3).map(([, orders], i) => telegramT(locale, 'rider.ranking.top_entry', {
    medal: RANK_MEDALS[i], position: i + 1, orders: formatNumber(orders),
  }));
  return [
    telegramT(locale, 'rider.ranking.title', { month: today.slice(0, 7) }),
    telegramT(locale, 'rider.ranking.position', {
      medal: myMedal, rank: formatNumber(rank), total: formatNumber(total),
    }),
    telegramT(locale, 'rider.ranking.my_orders', { orders: formatNumber(myTotal) }),
    '',
    telegramT(locale, 'rider.ranking.top_title'),
    ...topThree,
  ].join('\n');
}

async function notifyIbanAdmin(context, employee, action, requestId) {
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ موافقة', callback_data: `req:approve:${requestId}` },
        { text: '❌ رفض', callback_data: `req:reject:${requestId}` },
      ],
    ],
  } : undefined;

  await context.sendMessage(context.settings.admin_group_id, [
    '🏦 طلب تحديث آيبان جديد',
    `المندوب: ${employee.name}`,
    `الآيبان الجديد: ${action.newIban}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
    '',
    '⚠️ يُرجى مراجعة الطلب والموافقة من لوحة الإدارة أو اتخاذ القرار من الأزرار أدناه.',
  ].join('\n'), replyMarkup ? { replyMarkup } : {});
}

async function submitIban(context, employee, action, message) {
  const locale = context.locale;
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'iban_update',
    // Stored on the row and read by whoever reviews it. Written in the rider's language
    // because the rider is the author of the request.
    description: telegramT(locale, 'rider.iban.request_description', { iban: action.newIban }),
    new_iban: action.newIban,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.iban.duplicate');
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.iban.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyIbanAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.iban.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.iban.saved');
}

async function insertRiderRequest(adminClient, requestPayload) {
  const requestResponse = await adminClient.from('telegram_rider_requests').insert(requestPayload).select('id').maybeSingle();
  if (requestResponse.error?.code === '23505') return { duplicate: true, id: null };
  return { duplicate: false, id: throwIfError(requestResponse)?.id ?? null };
}

async function adminNotificationFailed(context, requestId, notifyAdmin) {
  try {
    await notifyAdmin();
    return false;
  } catch (error) {
    context.onAdminNotificationError?.(error, requestId);
    return true;
  }
}

async function notifyFaultAdmin(context, notification) {
  if (!context.settings.admin_group_id) return;
  const { employee, assignment, action, requestId } = notification;
  const plate = assignment.vehicles?.plate_number_en || assignment.vehicles?.plate_number;
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ تم المعالجة', callback_data: `req:approve:${requestId}` },
        { text: '❌ رفض/تجاهل', callback_data: `req:reject:${requestId}` },
      ],
    ],
  } : undefined;

  await context.callBot('sendPhoto', {
    chat_id: context.settings.admin_group_id,
    photo: action.photoFileId,
    caption: [
      '🚨 بلاغ عطل مركبة جديد',
      `المندوب: ${employee.name}`,
      `المركبة: ${plate}`,
      `الوصف: ${action.description.slice(0, 700)}`,
      `رقم الطلب: ${requestId ?? 'مسجل'}`,
    ].join('\n'),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

async function submitFault(context, employee, action, message) {
  const locale = context.locale;
  const assignment = await readCurrentVehicle(context.adminClient, employee.id);
  if (!assignment?.vehicles) return telegramT(locale, 'rider.fault.no_vehicle');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    vehicle_id: assignment.vehicle_id,
    request_type: 'vehicle_fault',
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
    telegram_photo_file_id: action.photoFileId,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.fault.duplicate');
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.fault.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyFaultAdmin(context, { employee, assignment, action, requestId: saved.id }),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.fault.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.fault.saved');
}

async function notifyAttendanceCorrectionAdmin(context, employee, action, requestId) {
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ موافقة (تعديل الحضور)', callback_data: `req:approve:${requestId}` },
        { text: '❌ رفض الطلب', callback_data: `req:reject:${requestId}` },
      ],
    ],
  } : undefined;

  await context.sendMessage(context.settings.admin_group_id, [
    '✍️ طلب تصحيح حضور جديد',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `السبب: ${action.description}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n'), replyMarkup ? { replyMarkup } : {});
}

async function submitAttendanceFix(context, employee, action, message) {
  const locale = context.locale;
  if (action.requestedDate > context.today) return telegramT(locale, 'rider.attendance_fix.future_date');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'attendance_correction',
    requested_date: action.requestedDate,
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.attendance_fix.duplicate');
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.attendance_fix.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyAttendanceCorrectionAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.attendance_fix.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.attendance_fix.saved');
}

async function notifyCheckInAdmin(context, { employee, action, requestId }) {
  const timeFormatted = action.timeStr || new Date().toLocaleTimeString('ar-SA');
  const captionText = [
    '🟢 إثبات حضور جديد (بالصورة)',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `الوقت: ${timeFormatted}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n');

  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ اعتماد الحضور', callback_data: `req:approve:${requestId}` },
        { text: '❌ رفض', callback_data: `req:reject:${requestId}` },
      ],
    ],
  } : undefined;

  const targets = new Set();
  if (context.settings.admin_group_id) targets.add(String(context.settings.admin_group_id));
  if (context.settings.admin_personal_chat_id) targets.add(String(context.settings.admin_personal_chat_id));

  for (const targetChatId of targets) {
    try {
      if (action.photoFileId) {
        await context.callBot('sendPhoto', {
          chat_id: targetChatId,
          photo: action.photoFileId,
          caption: captionText,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
      } else {
        await context.sendMessage(targetChatId, captionText, replyMarkup ? { replyMarkup } : {});
      }
    } catch {
      // ignore single destination error
    }
  }
}

async function submitCheckIn(context, employee, action, message) {
  const locale = context.locale;
  const now = new Date();
  // 24-hour Riyadh wall clock in both locales. `en-GB` is the formatter, not a language
  // choice: it is what produces HH:MM:SS, and the rider is reading digits and colons.
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_in',
    requested_date: requestedDate,
    description: action.description
      ?? telegramT(locale, action.descriptionKey ?? 'rider.check_in.description'),
    telegram_photo_file_id: action.photoFileId || null,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return telegramT(locale, 'rider.check_in.duplicate');

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckInAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return telegramT(locale, 'rider.check_in.saved', { time: timeStr });
}

async function notifyCheckOutAdmin(context, { employee, action, requestId }) {
  const timeFormatted = action.timeStr || new Date().toLocaleTimeString('ar-SA');
  const textMsg = [
    '🔴 تسجيل انصراف جديد',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `الوقت: ${timeFormatted}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n');

  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ اعتماد الانصراف', callback_data: `req:approve:${requestId}` },
        { text: '❌ رفض', callback_data: `req:reject:${requestId}` },
      ],
    ],
  } : undefined;

  const targets = new Set();
  if (context.settings.admin_group_id) targets.add(String(context.settings.admin_group_id));
  if (context.settings.admin_personal_chat_id) targets.add(String(context.settings.admin_personal_chat_id));

  for (const targetChatId of targets) {
    try {
      await context.sendMessage(targetChatId, textMsg, replyMarkup ? { replyMarkup } : {});
    } catch {
      // ignore
    }
  }
}

async function submitCheckOut(context, employee, action, message) {
  const locale = context.locale;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_out',
    requested_date: requestedDate,
    description: action.description
      ?? telegramT(locale, action.descriptionKey ?? 'rider.check_out.description'),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return telegramT(locale, 'rider.check_out.duplicate');

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckOutAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return telegramT(locale, 'rider.check_out.saved', { time: timeStr });
}

const RIDER_ACTION_REPLIES = {
  vehicle: async ({ context, employee, today }) => ({ text: await vehicleReply(context.adminClient, employee.id, today, context.locale) }),
  attendance: async ({ context, employee, today }) => ({ text: await attendanceReply(context.adminClient, employee.id, today, context.locale) }),
  documents: async ({ context, employee, today }) => ({ text: await documentsReply(context.adminClient, employee.id, today, context.locale) }),
  violations: ({ context, employee }) => violationReply(context.adminClient, employee.id, context.locale),
  performance: async ({ context, employee }) => ({ text: await performanceReply(context.adminClient, employee.id, context.locale) }),
  review: async ({ context, employee }) => ({ text: await reviewReply(context.adminClient, employee.id, context.locale) }),
  ranking: async ({ context, employee, today }) => ({ text: await rankingReply(context.adminClient, employee.id, today, context.locale) }),
  fault_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.fault.help') }),
  attendance_fix_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.attendance_fix.help') }),
  iban_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.iban.help') }),
  check_in_prompt: async ({ context }) => ({ text: telegramT(context.locale, 'rider.check_in.prompt') }),
  check_in_submit: async ({ context, employee, action, message }) => ({ text: await submitCheckIn(context, employee, action, message) }),
  check_out_submit: async ({ context, employee, action, message }) => ({ text: await submitCheckOut(context, employee, action, message) }),
  fault_submit: async ({ context, employee, action, message }) => ({ text: await submitFault(context, employee, action, message) }),
  attendance_fix_submit: async ({ context, employee, action, message }) => ({ text: await submitAttendanceFix(context, employee, action, message) }),
  iban_submit: async ({ context, employee, action, message }) => ({ text: await submitIban(context, employee, action, message) }),
};

/**
 * Runs one rider action and returns the reply.
 *
 * `locale` defaults to Arabic rather than being required. Every production caller passes
 * one — the webhook resolves it before it gets here — but the default means a caller
 * that forgets produces the previous behaviour instead of `undefined` reaching the
 * catalog, where it would silently resolve to Arabic anyway but with no record of why.
 */
export function replyForRiderSelfServiceAction(context, employee, action, message) {
  const actionReply = RIDER_ACTION_REPLIES[action.kind];
  if (!actionReply) return null;
  const scopedContext = {
    ...context,
    today: context.today ?? riyadhDate(),
    locale: context.locale ?? TELEGRAM_DEFAULT_LOCALE,
  };
  return actionReply({ context: scopedContext, employee, action, message, today: scopedContext.today });
}

async function riderOwnsViolation(adminClient, employeeId, violationId) {
  const ownershipResponse = await adminClient
    .from('external_deductions')
    .select('id')
    .eq('id', violationId)
    .eq('employee_id', employeeId)
    .eq('type', 'fine')
    .maybeSingle();
  return Boolean(throwIfError(ownershipResponse));
}

async function recordViolationAcknowledgement(context, employeeId, violationId, messageId) {
  const acknowledgementResponse = await context.adminClient.from('telegram_violation_acknowledgements').insert({
    violation_id: violationId,
    employee_id: employeeId,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: messageId,
  });
  if (acknowledgementResponse.error && acknowledgementResponse.error.code !== '23505') {
    throw new Error(acknowledgementResponse.error.message);
  }
}

export async function acknowledgeRiderViolation(context, employee, callbackQuery) {
  const locale = context.locale ?? TELEGRAM_DEFAULT_LOCALE;
  // The callback payload is parsed, never translated. The id is what ownership is
  // checked against below, so it has to survive verbatim.
  const match = /^violation_ack:([0-9a-f-]+)$/iu.exec(callbackQuery.data ?? '');
  if (!match || !UUID_PATTERN.test(match[1])) return { ignored: true };
  const violationId = match[1];
  if (!await riderOwnsViolation(context.adminClient, employee.id, violationId)) {
    await context.callBot('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: telegramT(locale, 'rider.violations.not_yours'),
      show_alert: true,
    });
    return { handled: true };
  }
  await recordViolationAcknowledgement(
    context, employee.id, violationId, callbackQuery.message?.message_id ?? null,
  );
  await context.callBot('answerCallbackQuery', {
    callback_query_id: callbackQuery.id,
    text: telegramT(locale, 'rider.violations.ack_recorded'),
  });
  return { handled: true };
}

function dueSoon(isoDate, today) {
  if (!isoDate) return false;
  const remaining = daysUntil(isoDate, today);
  return remaining >= -30 && remaining <= 30;
}

async function reserveAlert(context, employee, messageType, text) {
  const reservationResponse = await context.adminClient.from('telegram_notification_logs').insert({
    employee_id: employee.id,
    chat_id: String(employee.telegram_chat_id),
    message_type: messageType,
    message_text: text,
    status: 'pending',
    channel: 'telegram',
    notification_date: context.today,
  }).select('id').maybeSingle();
  if (reservationResponse.error?.code === '23505') return null;
  return throwIfError(reservationResponse)?.id ?? null;
}

async function finishAlert(adminClient, logId, status, errorMessage = null) {
  if (!logId) return;
  const completionResponse = await adminClient.from('telegram_notification_logs').update({
    status,
    error_message: errorMessage,
  }).eq('id', logId);
  throwIfError(completionResponse);
}

function employeeDocumentLines(employee, vehicle, today, locale) {
  const candidates = [
    ['rider.doc.residency', employee.residency_expiry],
    ['rider.doc.license', employee.license_expiry],
    ['rider.doc.health_insurance', employee.health_insurance_expiry],
    ['rider.doc.vehicle_registration_named', vehicle?.registration_expiry],
    ['rider.doc.vehicle_insurance_named', vehicle?.insurance_expiry],
    ['rider.doc.vehicle_authorization_named', vehicle?.authorization_expiry],
  ];
  return candidates
    .filter(([, date]) => dueSoon(date, today))
    .map(([labelKey, date]) => expiryLine(labelKey, date, today, locale));
}

function proactiveViolationMessage(violations, locale) {
  const lines = [telegramT(locale, 'rider.alert.violations_title')];
  const currency = telegramT(locale, 'rider.value.currency_sar');
  const buttons = [];
  violations.slice(0, 5).forEach((violation, index) => {
    lines.push('', telegramT(locale, 'rider.violations.entry', {
      index: index + 1,
      amount: formatNumber(violation.amount, 2),
      currency,
      date: formatDate(violation.incident_date, locale),
    }));
    if (violation.note) lines.push(violation.note.slice(0, 200));
    buttons.push([{
      text: telegramT(locale, 'rider.violations.ack_button', { index: index + 1 }),
      callback_data: `violation_ack:${violation.id}`,
    }]);
  });
  return { text: lines.join('\n'), replyMarkup: { inline_keyboard: buttons } };
}

async function sendReservedAlert(context, employee, messageType, message) {
  let logId;
  try {
    logId = await reserveAlert(context, employee, messageType, message.text);
  } catch {
    // A reservation failure (other than the expected duplicate, which
    // returns null above) must not reject this worker's promise — that
    // would abort the whole Promise.all batch in deliverRiderAlerts and
    // discard the outcomes of every other in-flight job.
    return 'failed';
  }
  if (!logId) return 'skipped';
  try {
    await context.sendMessage(employee.telegram_chat_id, message.text, { replyMarkup: message.replyMarkup });
    await finishAlert(context.adminClient, logId, 'sent');
    return 'sent';
  } catch (error) {
    await finishAlert(context.adminClient, logId, 'failed', error instanceof Error ? error.message.slice(0, 500) : 'Unknown error');
    return 'failed';
  }
}

async function alertRecipients(adminClient) {
  const recipientsResponse = await adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, preferred_language, residency_expiry, license_expiry, health_insurance_expiry')
    .eq('status', 'active')
    .not('telegram_chat_id', 'is', null)
    .limit(2000);
  return (throwIfError(recipientsResponse) ?? [])
    .filter(({ telegram_notifications_enabled: enabled }) => enabled !== false);
}

async function assignedVehiclesByEmployee(adminClient, employeeIds) {
  const assignmentsResponse = await adminClient
    .from('vehicle_assignments')
    .select('employee_id, vehicles(id, registration_expiry, insurance_expiry, authorization_expiry)')
    .in('employee_id', employeeIds)
    .is('returned_at', null)
    .is('end_date', null);
  const assignments = throwIfError(assignmentsResponse) ?? [];
  return new Map(assignments.map((assignment) => [assignment.employee_id, assignment.vehicles]));
}

async function recentViolations(adminClient, employeeIds, today) {
  const recentFrom = `${addDays(today, -30)}T00:00:00.000Z`;
  const violationsResponse = await adminClient
    .from('external_deductions')
    .select('id, employee_id, amount, incident_date, note, created_at')
    .in('employee_id', employeeIds)
    .eq('type', 'fine')
    .gte('created_at', recentFrom)
    .order('created_at', { ascending: false })
    .limit(5000);
  return throwIfError(violationsResponse) ?? [];
}

async function acknowledgedViolationIds(adminClient, violationIds) {
  if (!violationIds.length) return new Set();
  const acknowledgementsResponse = await adminClient
    .from('telegram_violation_acknowledgements')
    .select('violation_id')
    .in('violation_id', violationIds);
  return new Set((throwIfError(acknowledgementsResponse) ?? []).map(({ violation_id: id }) => id));
}

async function unacknowledgedViolationsByEmployee(adminClient, employeeIds, today) {
  const violations = await recentViolations(adminClient, employeeIds, today);
  const violationIds = violations.map(({ id }) => id);
  const acknowledged = await acknowledgedViolationIds(adminClient, violationIds);
  const violationsByEmployee = new Map();
  violations.filter(({ id }) => !acknowledged.has(id)).forEach((violation) => {
    const rows = violationsByEmployee.get(violation.employee_id) ?? [];
    rows.push(violation);
    violationsByEmployee.set(violation.employee_id, rows);
  });
  return violationsByEmployee;
}

function alertMessagesForEmployee(employee, vehicle, violations, today, locale) {
  const messages = [];
  const documentLines = employeeDocumentLines(employee, vehicle, today, locale);
  if (documentLines.length) {
    messages.push({
      type: 'document_expiry',
      message: {
        text: [
          telegramT(locale, 'rider.alert.documents_title'),
          ...documentLines,
          '',
          telegramT(locale, 'rider.alert.documents_footer'),
        ].join('\n'),
      },
    });
  }
  if (violations.length) {
    messages.push({
      type: 'unacknowledged_violations',
      message: proactiveViolationMessage(violations, locale),
    });
  }
  return messages;
}

function pendingRiderAlerts(employees, vehicleByEmployee, violationsByEmployee, today) {
  const pendingAlerts = [];
  for (const employee of employees) {
    // An outbound alert has no inbound message, so there is no Telegram `language_code`
    // to read — the employee's recorded preference is the only signal, and Arabic is the
    // fallback. Resolved per employee so one batch can send both languages.
    const locale = resolveTelegramLocale({
      employeePreferredLanguage: employee.preferred_language,
    });
    const messages = alertMessagesForEmployee(
      employee,
      vehicleByEmployee.get(employee.id),
      violationsByEmployee.get(employee.id) ?? [],
      today,
      locale,
    );
    messages.forEach((alert) => pendingAlerts.push({ employee, alert }));
  }
  return pendingAlerts;
}

async function deliverRiderAlerts(options, pendingAlerts) {
  const deliveryTotals = { sent: 0, skipped: 0, failed: 0 };
  let nextAlert = 0;
  const workerCount = Math.min(5, pendingAlerts.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextAlert < pendingAlerts.length) {
      const job = pendingAlerts[nextAlert];
      nextAlert += 1;
      const outcome = await sendReservedAlert(
        options, job.employee, job.alert.type, job.alert.message,
      );
      deliveryTotals[outcome] += 1;
    }
  }));
  return deliveryTotals;
}

export async function sendProactiveRiderAlerts(options) {
  const today = options.today ?? riyadhDate();
  const employees = await alertRecipients(options.adminClient);
  if (!employees.length) return { recipients: 0, sent: 0, skipped: 0, failed: 0 };
  const employeeIds = employees.map(({ id }) => id);
  const [vehicleByEmployee, violationsByEmployee] = await Promise.all([
    assignedVehiclesByEmployee(options.adminClient, employeeIds),
    unacknowledgedViolationsByEmployee(options.adminClient, employeeIds, today),
  ]);
  const pendingAlerts = pendingRiderAlerts(employees, vehicleByEmployee, violationsByEmployee, today);
  const deliveryTotals = await deliverRiderAlerts({ ...options, today }, pendingAlerts);
  return { recipients: employees.length, ...deliveryTotals };
}

export const telegramRiderInternals = {
  expiryLine,
};

/**
 * Resolves one rider request through the transactional RPC.
 *
 * Everything that used to happen here as separate statements — read, check
 * pending, write attendance or IBAN, mark resolved — now happens inside
 * resolve_telegram_rider_request under a row lock. Two things that were broken
 * are fixed by that move rather than by anything in this file:
 *
 *  - a crash between the attendance write and the status update left attendance
 *    recorded against a still-pending request, so approving again wrote it twice;
 *  - two administrators approving simultaneously both read status = 'pending'
 *    and both applied the effect.
 *
 * `allowedTypes` is the caller's authorized request types. It is passed into the
 * transaction and checked against the row's real request_type under lock, so an
 * attendance-scoped caller cannot resolve an iban_update by guessing its id.
 * Callers that omit it get the attendance/settings-free default of nothing,
 * which fails closed.
 */
export async function resolveRiderRequest(adminClient, {
  requestId,
  decision,
  allowedTypes,
  resolvedBy = null,
  resolvedByAdminName,
}) {
  const { data: request, error: readError } = await adminClient
    .from('telegram_rider_requests')
    .select('*, employees(id, name, telegram_chat_id)')
    .eq('id', requestId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  const { data, error } = await adminClient.rpc('resolve_telegram_rider_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_allowed_types: Array.isArray(allowedTypes) ? allowedTypes : [],
    p_resolved_by: resolvedBy,
    p_resolved_by_label: resolvedByAdminName ?? null,
    p_resolution_note: null,
  });

  if (error) {
    // WS011 is the RPC's "type not in allowed set". Surfaced as a refusal rather
    // than a crash so the caller can report it, but never as a success.
    if (error.code === 'WS011') return { success: false, reason: 'forbidden_request_type' };
    throw new Error(error.message);
  }

  const outcome = Array.isArray(data) ? data[0] : data;
  if (!outcome || outcome.applied !== true) {
    if (outcome?.outcome === 'already_resolved') {
      return { success: false, reason: 'already_resolved', status: outcome.current_status };
    }
    return { success: false, reason: 'not_found' };
  }

  return {
    success: true,
    status: outcome.current_status,
    request,
    employeeName: request?.employees?.name ?? 'المندوب',
    riderChatId: request?.telegram_chat_id || request?.employees?.telegram_chat_id,
  };
}

export async function getPendingRequestsSummary(adminClient) {
  const { data, error } = await adminClient
    .from('telegram_rider_requests')
    .select('id, request_type, description, requested_date, created_at, employees(name)')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) throw new Error(error.message);
  return data || [];
}

export async function getOperationsDailyStats(adminClient, todayDate) {
  const today = todayDate ?? riyadhDate();
  const [{ count: dailyOrdersCount }, { count: activeRidersCount }, { count: pendingRequestsCount }] = await Promise.all([
    adminClient.from('daily_orders').select('*', { count: 'exact', head: true }).eq('date', today),
    adminClient.from('employees').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    adminClient.from('telegram_rider_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);

  return {
    date: today,
    dailyOrders: dailyOrdersCount ?? 0,
    activeRiders: activeRidersCount ?? 0,
    pendingRequests: pendingRequestsCount ?? 0,
  };
}

export async function getRidersStatusOverview(adminClient) {
  const { data: riders, error } = await adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, status')
    .eq('status', 'active')
    .not('telegram_chat_id', 'is', null)
    .limit(20);

  if (error) throw new Error(error.message);
  return riders || [];
}

/**
 * Escapes free text for use as one value inside a PostgREST `.or(...)` filter.
 *
 * PostgREST parses `or=(a.ilike.%x%,b.ilike.%y%)` as a comma-separated list with
 * parenthesis nesting, so raw user text is a filter-injection vector: a comma
 * ends the current condition and starts another, and parentheses open a nested
 * logic group. `/find a,b.eq.c` was therefore an attacker-controlled query
 * fragment, and `%` / `_` additionally act as LIKE wildcards.
 *
 * The fix is PostgREST's own quoting rule rather than stripping characters:
 * a double-quoted value is taken literally, with `\` and `"` backslash-escaped
 * inside it. LIKE metacharacters are escaped separately, since quoting makes a
 * value literal to the *filter parser* but `ilike` still interprets `%` and `_`.
 */
export function postgrestLikePattern(rawValue) {
  const likeEscaped = String(rawValue).replace(/([\\%_])/gu, '\\$1');
  const quoted = likeEscaped.replace(/(["\\])/gu, '\\$1');
  return `"%${quoted}%"`;
}

export async function searchRiderForAdmin(adminClient, query) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return { kind: 'empty' };

  let empQuery = adminClient
    .from('employees')
    .select('id, name, name_en, national_id, phone, status, city, residency_expiry, license_expiry, telegram_chat_id, telegram_username');

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanQuery)) {
    empQuery = empQuery.eq('id', cleanQuery);
  } else if (/^\d+$/.test(cleanQuery)) {
    // Digits only by construction, so nothing to escape — but still quoted, so a
    // future relaxation of this branch cannot silently reintroduce injection.
    empQuery = empQuery.or(
      `national_id.ilike."%${cleanQuery}%",phone.ilike."%${cleanQuery}%",telegram_chat_id.eq.${cleanQuery}`,
    );
  } else {
    const pattern = postgrestLikePattern(cleanQuery);
    empQuery = empQuery.or(`name.ilike.${pattern},name_en.ilike.${pattern}`);
  }

  const { data: employees, error } = await empQuery.limit(10);
  if (error) throw new Error(error.message);
  if (!employees?.length) return { kind: 'not_found', query: cleanQuery };
  if (employees.length > 1) return { kind: 'multiple', query: cleanQuery, employees };

  const emp = employees[0];
  let vehicle = null;
  try {
    const assignment = await readCurrentVehicle(adminClient, emp.id);
    vehicle = assignment?.vehicles || null;
  } catch {
    vehicle = null;
  }

  let latestDate = null;
  try {
    const { data: orderData } = await adminClient
      .from('daily_orders')
      .select('date')
      .eq('employee_id', emp.id)
      .order('date', { ascending: false })
      .limit(1)
      .maybeSingle();
    latestDate = orderData?.date ?? null;
  } catch {
    latestDate = null;
  }

  const today = riyadhDate();
  const monthYear = (latestDate || today).slice(0, 7);

  let orderRow = null;
  if (latestDate) {
    try {
      const { data: rows } = await adminClient.rpc('rider_daily_notification_rows', {
        p_month_year: monthYear,
        p_date: latestDate,
        p_employee_ids: [emp.id],
      });
      orderRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      orderRow = null;
    }
  }

  return {
    kind: 'single',
    employee: emp,
    vehicle,
    orderRow,
    latestDate,
    monthYear,
  };
}

export function formatAdminRiderCard(data) {
  const { employee: emp, vehicle, orderRow, latestDate, monthYear } = data;
  const statusEmoji = emp.status === 'active' ? '🟢 نشط' : '🔴 غير نشط';
  const tgStatus = emp.telegram_chat_id ? `✅ مربوط (${emp.telegram_username ? '@' + emp.telegram_username : 'ID: ' + emp.telegram_chat_id})` : '❌ غير مربوط';

  const lines = [
    '🛵 *بطاقة بيانات المندوب*:',
    '━━━━━━━━━━━━━━━━━━',
    `👤 *الاسم*: ${emp.name}`,
    `💼 *الحالة*: ${statusEmoji}`,
    `🪪 *رقم الهوية / الإقامة*: \`${emp.national_id || 'غير مسجل'}\``,
    `📞 *رقم الجوال*: \`${emp.phone || 'غير مسجل'}\``,
  ];

  if (emp.city) lines.push(`🏙️ *المدينة / الفرع*: ${emp.city}`);
  lines.push(`📱 *حالة التليجرام*: ${tgStatus}`);
  lines.push('');

  if (vehicle) {
    const vName = [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ') || vehicle.type || 'مركبة';
    lines.push(`🚗 *المركبة المسندة*: ${vName}`);
    lines.push(`🔢 *رقم اللوحة*: \`${vehicle.plate_number_en || vehicle.plate_number}\``);
  } else {
    lines.push('🚗 *المركبة*: لا توجد مركبة مسندة حالياً');
  }
  lines.push('');

  if (orderRow) {
    const daily = Number(orderRow.daily_orders ?? 0).toLocaleString('en-US');
    const month = Number(orderRow.month_total ?? 0).toLocaleString('en-US');
    const target = Number(orderRow.target_orders || 0);
    const remaining = Math.max(target - Number(orderRow.month_total || 0), 0);

    lines.push('📊 *إحصائيات الإنجاز والطلبات*:');
    if (latestDate) {
      const formattedLatestDate = latestDate.split('-').reverse().join('-');
      lines.push(`📦 *طلبات آخر يوم (${formattedLatestDate})*: *${daily}* طلب`);
    }
    lines.push(`📈 *إجمالي الشهر (${monthYear})*: *${month}* طلب`);
    if (target > 0) {
      lines.push(`🎯 *التارجت الشهري*: *${target.toLocaleString('en-US')}* طلب (المتبقي: *${remaining.toLocaleString('en-US')}*)`);
    }
  } else {
    lines.push('📊 *الطلبات*: لا توجد طلبات مسجلة');
  }

  return lines.join('\n');
}

export function formatMultipleRidersFound(query, employees) {
  const lines = [
    `🔍 *نتائج البحث عن:* \`${query}\` (تم العثور على ${employees.length}):`,
    '━━━━━━━━━━━━━━━━━━',
  ];
  employees.forEach((emp, i) => {
    lines.push(`${i + 1}. *${emp.name}* (${emp.status === 'active' ? '🟢' : '🔴'})`);
    lines.push(`   🪪 \`${emp.national_id || 'بدون إقامة'}\` | 📞 \`${emp.phone || 'بدون جوال'}\``);
    lines.push(`   🔎 للتفاصيل أرسل: \`/find ${emp.national_id || emp.id}\``);
    lines.push('');
  });
  return lines.join('\n');
}
