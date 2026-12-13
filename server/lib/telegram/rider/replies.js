/** Rider self-service read-only replies and the action dispatch table. */

import { telegramT } from '../core/i18n.js';
import { TELEGRAM_DEFAULT_LOCALE } from '../core/locale.js';
import { riyadhToday as riyadhDate } from '../core/time.js';
import { riderMenuLabel } from '../core/riderMenu.js';
import { addDays, expiryLine, formatDate, formatNumber, readCurrentVehicle, throwIfError, translateStoredValue } from './common.js';
import { documentHelpText, submitAttendanceFix, submitCheckIn, submitCheckOut, submitDocumentUpdate, submitFault, submitIban, submitLanguageChange, submitNameChange, submitPhoneChange } from './submissions.js';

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
  // Read-only — renewal happens through /iqama, /id, /license, /personalphoto
  // (see documentUpdateAction), reachable from "📝 Request Data Update".
  return [
    telegramT(locale, 'rider.documents.title'),
    expiryLine('rider.doc.residency', employee.residency_expiry, today, locale),
    expiryLine('rider.doc.license', employee.license_expiry, today, locale),
    expiryLine('rider.doc.health_insurance', employee.health_insurance_expiry, today, locale),
    ...vehicleDocumentLines(vehicle, today, locale),
  ].join('\n');
}

const SPONSORSHIP_STATUS_KEYS = {
  sponsored: 'rider.profile.sponsorship.sponsored',
  not_sponsored: 'rider.profile.sponsorship.not_sponsored',
  absconded: 'rider.profile.sponsorship.absconded',
  terminated: 'rider.profile.sponsorship.terminated',
};

const LICENSE_STATUS_KEYS = {
  has_license: 'rider.profile.license_status.has_license',
  no_license: 'rider.profile.license_status.no_license',
  applied: 'rider.profile.license_status.applied',
};

/** "My Profile": every field is read-only here — see rider.request_update.* for edits. */
async function employeeProfileRow(adminClient, employeeId) {
  const response = await adminClient
    .from('employees')
    .select([
      'name', 'phone', 'nationality', 'job_title', 'preferred_language', 'sponsorship_status',
      'license_status', 'residency_expiry', 'health_insurance_expiry', 'license_expiry', 'iban',
      'id_photo_url', 'iqama_photo_url', 'license_photo_url', 'personal_photo_url',
    ].join(', '))
    .eq('id', employeeId)
    .maybeSingle();
  return throwIfError(response) ?? {};
}

function profileDocumentLine(locale, labelKey, storedUrl) {
  return telegramT(locale, storedUrl ? 'rider.profile.doc_on_file' : 'rider.profile.doc_missing', {
    label: telegramT(locale, labelKey),
  });
}

function maskTail(value, visible = 4) {
  if (!value) return value;
  const text = String(value).trim();
  if (text.length <= visible) return '****';
  return `${'*'.repeat(Math.min(text.length - visible, 12))}${text.slice(-visible)}`;
}

async function profileReply(adminClient, employeeId, locale, { maskSensitive = false } = {}) {
  const employee = await employeeProfileRow(adminClient, employeeId);
  const notRecorded = telegramT(locale, 'rider.value.not_recorded');
  const orNotRecorded = (value) => value ?? notRecorded;
  const phoneDisplay = maskSensitive ? maskTail(employee.phone) : employee.phone;
  const ibanDisplay = maskSensitive ? maskTail(employee.iban) : employee.iban;

  return [
    telegramT(locale, 'rider.profile.title'),
    '',
    telegramT(locale, 'rider.profile.field_name', { value: orNotRecorded(employee.name) }),
    telegramT(locale, 'rider.profile.field_phone', { value: orNotRecorded(phoneDisplay) }),
    telegramT(locale, 'rider.profile.field_nationality', { value: orNotRecorded(employee.nationality) }),
    telegramT(locale, 'rider.profile.field_job_title', { value: orNotRecorded(employee.job_title) }),
    telegramT(locale, 'rider.profile.field_language', {
      value: telegramT(locale, employee.preferred_language === 'en' ? 'rider.profile.language.en' : 'rider.profile.language.ar'),
    }),
    telegramT(locale, 'rider.profile.field_sponsorship_status', {
      value: translateStoredValue(locale, SPONSORSHIP_STATUS_KEYS, employee.sponsorship_status),
    }),
    telegramT(locale, 'rider.profile.field_license_status', {
      value: translateStoredValue(locale, LICENSE_STATUS_KEYS, employee.license_status),
    }),
    telegramT(locale, 'rider.profile.field_residency_expiry', { value: formatDate(employee.residency_expiry, locale) }),
    telegramT(locale, 'rider.profile.field_health_insurance_expiry', { value: formatDate(employee.health_insurance_expiry, locale) }),
    telegramT(locale, 'rider.profile.field_license_expiry', { value: formatDate(employee.license_expiry, locale) }),
    telegramT(locale, 'rider.profile.field_iban', { value: orNotRecorded(ibanDisplay) }),
    '',
    telegramT(locale, 'rider.profile.documents_title'),
    profileDocumentLine(locale, 'rider.doc.id_document', employee.id_photo_url),
    profileDocumentLine(locale, 'rider.doc.residency', employee.iqama_photo_url),
    profileDocumentLine(locale, 'rider.doc.license', employee.license_photo_url),
    profileDocumentLine(locale, 'rider.doc.personal', employee.personal_photo_url),
    '',
    telegramT(locale, 'rider.profile.footer_hint'),
  ].join('\n');
}

const MY_REQUESTS_STATUS_KEYS = {
  pending: 'rider.my_requests.status.pending',
  resolved: 'rider.my_requests.status.resolved',
  rejected: 'rider.my_requests.status.rejected',
};

/** Request type → the menu label already declared for it. Reused, not duplicated. */
const REQUEST_TYPE_LABEL_KEYS = {
  attendance_correction: 'rider.menu.attendance_fix',
  vehicle_fault: 'rider.menu.fault',
  iban_update: 'rider.menu.iban',
  check_in: 'rider.menu.check_in',
  check_out: 'rider.menu.check_out',
  name_change: 'rider.menu.name_change',
  phone_change: 'rider.menu.phone_change',
  language_change: 'rider.menu.language_change',
  document_update_id: 'rider.menu.document_update_id',
  document_update_iqama: 'rider.menu.document_update_iqama',
  document_update_license: 'rider.menu.document_update_license',
  document_update_personal: 'rider.menu.document_update_personal',
};

/** "My Requests": only this rider's own requests — the query is scoped by employeeId. */
async function myRequestsReply(adminClient, employeeId, locale) {
  const response = await adminClient
    .from('telegram_rider_requests')
    .select('request_type, status, created_at, resolution_note')
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false })
    .limit(10);
  const rows = throwIfError(response) ?? [];
  if (rows.length === 0) return telegramT(locale, 'rider.my_requests.empty');

  const lines = [telegramT(locale, 'rider.my_requests.title'), ''];
  for (const row of rows) {
    const typeLabelKey = REQUEST_TYPE_LABEL_KEYS[row.request_type];
    const typeLabel = typeLabelKey ? telegramT(locale, typeLabelKey) : row.request_type;
    const statusLabel = telegramT(locale, MY_REQUESTS_STATUS_KEYS[row.status] ?? 'rider.my_requests.status.pending');
    lines.push(telegramT(locale, 'rider.my_requests.entry', {
      status: statusLabel,
      type: typeLabel,
      date: formatDate(String(row.created_at ?? '').slice(0, 10), locale),
    }));
    if (row.status !== 'pending' && row.resolution_note) {
      lines.push(telegramT(locale, 'rider.my_requests.note', { note: String(row.resolution_note).slice(0, 160) }));
    }
  }
  return lines.join('\n');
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
  profile: async ({ context, employee }) => ({
    text: await profileReply(context.adminClient, employee.id, context.locale, {
      maskSensitive: context.maskSensitive === true,
    }),
  }),
  request_update: async ({ context }) => ({ text: telegramT(context.locale, 'rider.request_update.body') }),
  my_requests: async ({ context, employee }) => ({ text: await myRequestsReply(context.adminClient, employee.id, context.locale) }),
  name_change_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.name.help') }),
  phone_change_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.phone.help') }),
  language_change_help: async ({ context }) => ({ text: telegramT(context.locale, 'rider.language.help') }),
  document_update_id_help: async ({ context }) => ({ text: documentHelpText(context.locale, 'document_update_id') }),
  document_update_iqama_help: async ({ context }) => ({ text: documentHelpText(context.locale, 'document_update_iqama') }),
  document_update_license_help: async ({ context }) => ({ text: documentHelpText(context.locale, 'document_update_license') }),
  document_update_personal_help: async ({ context }) => ({ text: documentHelpText(context.locale, 'document_update_personal') }),
  name_change_submit: async ({ context, employee, action, message }) => ({ text: await submitNameChange(context, employee, action, message) }),
  phone_change_submit: async ({ context, employee, action, message }) => ({ text: await submitPhoneChange(context, employee, action, message) }),
  language_change_submit: async ({ context, employee, action, message }) => ({ text: await submitLanguageChange(context, employee, action, message) }),
  document_update_id_submit: async ({ context, employee, action, message }) => ({ text: await submitDocumentUpdate(context, employee, action, message, 'document_update_id') }),
  document_update_iqama_submit: async ({ context, employee, action, message }) => ({ text: await submitDocumentUpdate(context, employee, action, message, 'document_update_iqama') }),
  document_update_license_submit: async ({ context, employee, action, message }) => ({ text: await submitDocumentUpdate(context, employee, action, message, 'document_update_license') }),
  document_update_personal_submit: async ({ context, employee, action, message }) => ({ text: await submitDocumentUpdate(context, employee, action, message, 'document_update_personal') }),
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
