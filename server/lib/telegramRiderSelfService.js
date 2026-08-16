const SELF_SERVICE_LABELS = {
  checkIn: '🟢 تسجيل حضور (Check-In)',
  checkOut: '🔴 تسجيل انصراف (Check-Out)',
  vehicle: '🚗 المركبة والصيانة',
  fault: '📷 الإبلاغ عن عطل',
  attendance: '🕒 الحضور والانصراف',
  attendanceFix: '✍️ طلب تصحيح حضور',
  documents: '📄 المستندات',
  violations: '⚠️ المخالفات',
  performance: '📊 الأداء',
  review: '📋 تقييم الأداء',
  ranking: '🏆 الترتيب',
  iban: '🏦 تحديث الآيبان',
};

export const RIDER_SELF_SERVICE_KEYBOARD_ROWS = [
  [{ text: SELF_SERVICE_LABELS.checkIn }, { text: SELF_SERVICE_LABELS.checkOut }],
  [{ text: SELF_SERVICE_LABELS.vehicle }, { text: SELF_SERVICE_LABELS.attendance }],
  [{ text: SELF_SERVICE_LABELS.documents }, { text: SELF_SERVICE_LABELS.violations }],
  [{ text: SELF_SERVICE_LABELS.performance }, { text: SELF_SERVICE_LABELS.fault }],
  [{ text: SELF_SERVICE_LABELS.review }, { text: SELF_SERVICE_LABELS.ranking }],
  [{ text: SELF_SERVICE_LABELS.attendanceFix }, { text: SELF_SERVICE_LABELS.iban }],
];

export const RIDER_SELF_SERVICE_COMMANDS = [
  { command: 'checkin', description: 'تسجيل حضور اليوم (مع إرفاق صورة سيلفي)' },
  { command: 'checkout', description: 'تسجيل انصراف اليوم' },
  { command: 'vehicle', description: 'المركبة المسندة وآخر صيانة' },
  { command: 'fault', description: 'طريقة إرسال بلاغ عطل بصورة' },
  { command: 'attendance', description: 'حضور اليوم وملخص الشهر' },
  { command: 'attendance_fix', description: 'طلب تصحيح حضور YYYY-MM-DD السبب' },
  { command: 'documents', description: 'حالة المستندات ومواعيد الانتهاء' },
  { command: 'violations', description: 'المخالفات المسجلة والإقرار بالاطلاع' },
  { command: 'performance', description: 'نسبة التارجت ومتوسط الأسبوع' },
  { command: 'review', description: 'آخر تقييم رسمي لأدائك' },
  { command: 'ranking', description: 'ترتيبك بين المندوبين هذا الشهر' },
  { command: 'iban', description: 'تحديث رقم آيبان SA حسابك البنكي' },
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SAUDI_IBAN_PATTERN = /^SA\d{22}$/u;
const ATTENDANCE_STATUS = {
  present: 'حاضر',
  absent: 'غائب',
  leave: 'إجازة',
  sick: 'مرضي',
  late: 'متأخر',
};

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

function readOnlyAction(text, command) {
  if (text === SELF_SERVICE_LABELS.vehicle || command === '/vehicle') return { kind: 'vehicle' };
  if (text === SELF_SERVICE_LABELS.attendance || command === '/attendance') return { kind: 'attendance' };
  if (text === SELF_SERVICE_LABELS.documents || command === '/documents') return { kind: 'documents' };
  if (text === SELF_SERVICE_LABELS.violations || command === '/violations') return { kind: 'violations' };
  if (text === SELF_SERVICE_LABELS.performance || command === '/performance') return { kind: 'performance' };
  if (text === SELF_SERVICE_LABELS.review || command === '/review') return { kind: 'review' };
  if (text === SELF_SERVICE_LABELS.ranking || command === '/ranking') return { kind: 'ranking' };
  return null;
}

function faultAction(message, text, command) {
  if (text === SELF_SERVICE_LABELS.fault) return { kind: 'fault_help' };
  if (command !== '/fault') return null;
  const description = text.replace(/^\/fault(?:@\w+)?/iu, '').trim();
  const photoFileId = message?.photo?.at(-1)?.file_id ?? null;
  if (!photoFileId || description.length < 3) return { kind: 'fault_help' };
  return { kind: 'fault_submit', description: description.slice(0, 1000), photoFileId };
}

function attendanceCorrectionAction(text, command) {
  if (text === SELF_SERVICE_LABELS.attendanceFix) return { kind: 'attendance_fix_help' };
  if (command !== '/attendance_fix') return null;
  const match = /^\/attendance_fix(?:@\w+)?\s+(\d{4}-\d{2}-\d{2})\s+(.+)$/iu.exec(text);
  if (!match || !isRealIsoDate(match[1]) || match[2].trim().length < 3) return { kind: 'attendance_fix_help' };
  return {
    kind: 'attendance_fix_submit',
    requestedDate: match[1],
    description: match[2].trim().slice(0, 1000),
  };
}

function ibanAction(text, command) {
  if (text === SELF_SERVICE_LABELS.iban) return { kind: 'iban_help' };
  if (command !== '/iban') return null;
  const rawIban = text.replace(/^\/iban(?:@\w+)?/iu, '').trim().replace(/\s+/gu, '').toUpperCase();
  if (!SAUDI_IBAN_PATTERN.test(rawIban)) return { kind: 'iban_help' };
  return { kind: 'iban_submit', newIban: rawIban };
}

function checkInAction(message, text, command) {
  const photoFileId = message?.photo?.at(-1)?.file_id ?? null;
  const isCheckInLabel = text === SELF_SERVICE_LABELS.checkIn || command === '/checkin';
  const isPhotoCheckIn = photoFileId && (command !== '/fault') && (isCheckInLabel || /حضور|check/iu.test(text) || !text);

  if (isPhotoCheckIn) {
    const desc = text.replace(/^\/checkin(?:@\w+)?/iu, '').trim() || 'تسجيل حضور بالصورة عبر تليجرام';
    return {
      kind: 'check_in_submit',
      photoFileId,
      description: desc.slice(0, 1000),
    };
  }

  if (isCheckInLabel) {
    return { kind: 'check_in_prompt' };
  }

  return null;
}

function checkOutAction(text, command) {
  if (text === SELF_SERVICE_LABELS.checkOut || command === '/checkout') {
    const desc = text === SELF_SERVICE_LABELS.checkOut
      ? 'تسجيل انصراف عبر تليجرام'
      : (text.replace(/^\/checkout(?:@\w+)?/iu, '').trim() || 'تسجيل انصراف عبر تليجرام');
    return {
      kind: 'check_out_submit',
      description: desc.slice(0, 1000),
    };
  }
  return null;
}

export function parseRiderSelfServiceAction(message) {
  const text = (message?.text ?? message?.caption ?? '').trim();
  const command = commandName(text);
  return checkInAction(message, text, command)
    ?? checkOutAction(text, command)
    ?? readOnlyAction(text, command)
    ?? faultAction(message, text, command)
    ?? attendanceCorrectionAction(text, command)
    ?? ibanAction(text, command);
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
const formatDate = (isoDate) => isoDate ? isoDate.split('-').reverse().join('-') : 'غير مسجل';

function daysUntil(isoDate, today) {
  return Math.round((Date.parse(`${isoDate}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / 86_400_000);
}

function expiryLine(label, isoDate, today) {
  if (!isoDate) return `• ${label}: غير مسجل`;
  const remaining = daysUntil(isoDate, today);
  if (remaining < 0) return `🔴 ${label}: انتهى منذ ${formatNumber(Math.abs(remaining))} يوم (${formatDate(isoDate)})`;
  if (remaining === 0) return `🔴 ${label}: ينتهي اليوم (${formatDate(isoDate)})`;
  const marker = remaining <= 30 ? '🟠' : '🟢';
  return `${marker} ${label}: ${formatDate(isoDate)} — متبقي ${formatNumber(remaining)} يوم`;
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

function maintenanceSummary(maintenance) {
  if (!maintenance) return '🔧 لا توجد صيانة مسجلة لهذه المركبة.';
  return `🔧 آخر صيانة: ${formatDate(maintenance.maintenance_date)}\nالنوع: ${maintenance.type} — الحالة: ${maintenance.status}`;
}

async function vehicleReply(adminClient, employeeId, today) {
  const assignment = await readCurrentVehicle(adminClient, employeeId);
  const vehicle = assignment?.vehicles;
  if (!vehicle) return '🚗 لا توجد مركبة مسندة إليك حاليًا.';
  const maintenance = await readLastMaintenance(adminClient, vehicle.id);
  const vehicleName = [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ') || vehicle.type;
  return [
    '🚗 المركبة المسندة',
    `اللوحة: ${vehicle.plate_number_en || vehicle.plate_number}`,
    `المركبة: ${vehicleName}`,
    `تاريخ الاستلام: ${formatDate(assignment.start_date)}`,
    '', maintenanceSummary(maintenance), '',
    expiryLine('الاستمارة', vehicle.registration_expiry, today),
    expiryLine('التأمين', vehicle.insurance_expiry, today),
    expiryLine('التفويض', vehicle.authorization_expiry, today),
    '', 'للإبلاغ عن عطل بصورة اضغط «📷 الإبلاغ عن عطل».',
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

function attendanceMonthSummary(rows) {
  const count = (status) => rows.filter((row) => row.status === status).length;
  const lateCount = rows.filter((row) => row.status === 'late' || row.late === true).length;
  return [
    `حضور: ${formatNumber(count('present'))} — تأخير: ${formatNumber(lateCount)}`,
    `غياب: ${formatNumber(count('absent'))} — إجازة/مرضي: ${formatNumber(count('leave') + count('sick'))}`,
  ];
}

function todayAttendanceLines(current) {
  if (!current) return ['الحالة: لا يوجد سجل حضور لليوم'];
  return [
    `الحالة: ${ATTENDANCE_STATUS[current.status] ?? current.status}`,
    `الحضور: ${current.check_in ?? 'غير مسجل'} — الانصراف: ${current.check_out ?? 'غير مسجل'}`,
  ];
}

async function attendanceReply(adminClient, employeeId, today) {
  const rows = await attendanceRows(adminClient, employeeId, today);
  const current = rows.find((row) => row.date === today);
  return [
    `🕒 حضور اليوم ${formatDate(today)}`,
    ...todayAttendanceLines(current),
    '', `📅 ملخص شهر ${today.slice(0, 7)}`,
    ...attendanceMonthSummary(rows),
    '', 'لطلب تصحيح استخدم: /attendance_fix YYYY-MM-DD السبب',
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

function vehicleDocumentLines(vehicle, today) {
  if (!vehicle) return [];
  return [
    '', `🚗 مستندات المركبة ${vehicle.plate_number_en || vehicle.plate_number}`,
    expiryLine('الاستمارة', vehicle.registration_expiry, today),
    expiryLine('التأمين', vehicle.insurance_expiry, today),
    expiryLine('التفويض', vehicle.authorization_expiry, today),
  ];
}

async function documentsReply(adminClient, employeeId, today) {
  const [employee, assignment] = await Promise.all([
    employeeDocumentDates(adminClient, employeeId),
    readCurrentVehicle(adminClient, employeeId),
  ]);
  const vehicle = assignment?.vehicles;
  return [
    '📄 حالة المستندات',
    expiryLine('الإقامة', employee.residency_expiry, today),
    expiryLine('رخصة القيادة', employee.license_expiry, today),
    expiryLine('التأمين الصحي', employee.health_insurance_expiry, today),
    ...vehicleDocumentLines(vehicle, today),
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

function violationPresentation(violations, acknowledged) {
  const lines = ['⚠️ المخالفات المسجلة'];
  const buttons = [];
  violations.forEach((violation, index) => {
    const seen = acknowledged.has(violation.id);
    lines.push('', `${index + 1}) ${formatNumber(violation.amount, 2)} ر.س — ${formatDate(violation.incident_date)}`);
    lines.push(`الحالة: ${violation.approval_status}${violation.note ? `\nالتفاصيل: ${violation.note.slice(0, 250)}` : ''}`);
    lines.push(seen ? '✅ تم الاطلاع' : '🆕 لم يتم الاطلاع');
    if (!seen) buttons.push([{ text: `تم الاطلاع على المخالفة ${index + 1}`, callback_data: `violation_ack:${violation.id}` }]);
  });
  return {
    text: lines.join('\n'),
    replyMarkup: buttons.length ? { inline_keyboard: buttons } : null,
  };
}

async function violationReply(adminClient, employeeId) {
  const violations = await readViolations(adminClient, employeeId);
  if (!violations.length) return { text: '✅ لا توجد مخالفات مسجلة على حسابك.', replyMarkup: null };
  const violationIds = violations.map(({ id }) => id);
  const acknowledged = await acknowledgedViolations(adminClient, employeeId, violationIds);
  return violationPresentation(violations, acknowledged);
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

function performanceAdvice(target, monthTotal, achievement) {
  if (target <= 0) return 'لا يوجد تارجت مسجل؛ راجع الإدارة لتحديد هدف الشهر.';
  if (achievement < 50) return 'ركّز على رفع المتوسط اليومي وتقليل الأيام منخفضة الطلبات.';
  if (achievement < 100) {
    return `متبقي ${formatNumber(Math.max(target - monthTotal, 0))} طلب؛ حافظ على متوسط أعلى خلال الأيام القادمة.`;
  }
  return 'أحسنت، حققت التارجت. حافظ على الجودة والاستمرارية.';
}

function performanceMetrics(days, report) {
  const weeklyTotal = days.reduce((sum, row) => sum + Number(row.total_orders ?? 0), 0);
  const bestDays = [...days]
    .sort((a, b) => Number(b.total_orders) - Number(a.total_orders))
    .slice(0, 3)
    .map((row) => `${formatDate(row.date)} (${formatNumber(row.total_orders)})`);
  const monthTotal = Number(report?.month_total ?? 0);
  const target = Number(report?.target_orders ?? 0);
  const achievement = target > 0 ? (monthTotal / target) * 100 : 0;
  return { weeklyAverage: weeklyTotal / 7, bestDays, monthTotal, target, achievement };
}

async function performanceReply(adminClient, employeeId) {
  const latestDate = await latestPerformanceDate(adminClient, employeeId);
  if (!latestDate) return '📊 لا توجد طلبات مسجلة لحسابك حتى الآن.';
  const [days, report] = await Promise.all([
    weeklyPerformanceDays(adminClient, employeeId, latestDate),
    targetPerformance(adminClient, employeeId, latestDate),
  ]);
  const metrics = performanceMetrics(days, report);
  const advice = performanceAdvice(metrics.target, metrics.monthTotal, metrics.achievement);
  return [
    `📊 الأداء حتى ${formatDate(latestDate)}`,
    metrics.target > 0 ? `تحقيق التارجت: ${formatNumber(metrics.achievement, 1)}% (${formatNumber(metrics.monthTotal)} من ${formatNumber(metrics.target)})` : `طلبات الشهر: ${formatNumber(metrics.monthTotal)}`,
    `متوسط آخر 7 أيام: ${formatNumber(metrics.weeklyAverage, 1)} طلب/يوم`,
    `أفضل الأيام: ${metrics.bestDays.length ? metrics.bestDays.join('، ') : 'لا يوجد'}`,
    '', `💡 ${advice}`,
  ].join('\n');
}

const SCORE_BAR_FILLED = '⭐';
const SCORE_BAR_EMPTY = '☆';
function scoreBar(score) {
  return SCORE_BAR_FILLED.repeat(score) + SCORE_BAR_EMPTY.repeat(10 - score);
}

async function reviewReply(adminClient, employeeId) {
  const reviewResponse = await adminClient
    .from('hr_performance_reviews')
    .select('month_year, attendance_score, performance_score, behavior_score, commitment_score, notes')
    .eq('employee_id', employeeId)
    .order('month_year', { ascending: false })
    .limit(1)
    .maybeSingle();
  const review = throwIfError(reviewResponse);
  if (!review) return '📋 لا يوجد تقييم رسمي مسجل لك حتى الآن.';
  const avg = (review.attendance_score + review.performance_score + review.behavior_score + review.commitment_score) / 4;
  const lines = [
    `📋 تقييم الأداء — ${review.month_year}`,
    '',
    `الحضور:   ${scoreBar(review.attendance_score)} (${review.attendance_score}/10)`,
    `الأداء:   ${scoreBar(review.performance_score)} (${review.performance_score}/10)`,
    `السلوك:   ${scoreBar(review.behavior_score)} (${review.behavior_score}/10)`,
    `الالتزام: ${scoreBar(review.commitment_score)} (${review.commitment_score}/10)`,
    '',
    `المتوسط: ${formatNumber(avg, 1)}/10`,
  ];
  if (review.notes) lines.push('', `💬 ملاحظات المشرف:`, review.notes.slice(0, 500));
  return lines.join('\n');
}

async function rankingReply(adminClient, employeeId, today) {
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
  if (rankIndex === -1) return '🏆 لا توجد بيانات كافية لحساب ترتيبك هذا الشهر.';
  const rank = rankIndex + 1;
  const total = sorted.length;
  const myTotal = totals.get(employeeId) ?? 0;
  const RANK_MEDALS = ['🥇', '🥈', '🥉'];
  const myMedal = RANK_MEDALS[rankIndex] ?? '📊';
  const topThree = sorted.slice(0, 3).map(([, orders], i) => `${RANK_MEDALS[i]} المركز ${i + 1}: ${formatNumber(orders)} طلب`);
  return [
    `🏆 الترتيب — شهر ${today.slice(0, 7)}`,
    `${myMedal} أنت في المركز ${formatNumber(rank)} من ${formatNumber(total)} مندوب`,
    `طلباتك هذا الشهر: ${formatNumber(myTotal)} طلب`,
    '',
    'أفضل 3 مناديب:',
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
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'iban_update',
    description: `طلب تحديث الآيبان إلى ${action.newIban}`,
    new_iban: action.newIban,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return '✅ هذا الطلب مسجل بالفعل.';
  if (!context.settings.admin_group_id) {
    return `✅ تم تسجيل طلب تحديث الآيبان (${saved.id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.`;
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyIbanAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? `✅ تم تسجيل طلب التحديث (${saved.id})، لكن تعذر إرسال التنبيه الفوري للإدارة.`
    : '✅ تم إرسال طلب تحديث الآيبان للإدارة. سيتم تطبيق التغيير بعد مراجعتها.';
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
  const assignment = await readCurrentVehicle(context.adminClient, employee.id);
  if (!assignment?.vehicles) return 'لا توجد مركبة مسندة إليك حاليًا، لذلك لم يتم إنشاء البلاغ.';
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    vehicle_id: assignment.vehicle_id,
    request_type: 'vehicle_fault',
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
    telegram_photo_file_id: action.photoFileId,
  });
  if (saved.duplicate) return '✅ هذا البلاغ مسجل بالفعل.';
  if (!context.settings.admin_group_id) return `✅ تم تسجيل بلاغ العطل (${saved.id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.`;
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyFaultAdmin(context, { employee, assignment, action, requestId: saved.id }),
  );
  return notificationFailed
    ? `✅ تم تسجيل بلاغ العطل (${saved.id})، لكن تعذر إرسال التنبيه الفوري للإدارة.`
    : '✅ تم تسجيل بلاغ العطل وإرساله للإدارة.';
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
  if (action.requestedDate > context.today) return 'لا يمكن طلب تصحيح حضور لتاريخ مستقبلي.';
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'attendance_correction',
    requested_date: action.requestedDate,
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return '✅ هذا الطلب مسجل بالفعل.';
  if (!context.settings.admin_group_id) return `✅ تم تسجيل طلب التصحيح (${saved.id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.`;
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyAttendanceCorrectionAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? `✅ تم تسجيل طلب التصحيح (${saved.id})، لكن تعذر إرسال التنبيه الفوري للإدارة.`
    : '✅ تم تسجيل طلب تصحيح الحضور وإرساله للإدارة.';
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
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_in',
    requested_date: requestedDate,
    description: action.description || 'تسجيل حضور عبر تليجرام',
    telegram_photo_file_id: action.photoFileId || null,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return '✅ طلب حضورك لهذا اليوم مسجل بالفعل وقيد المراجعة.';

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckInAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return `✅ تم استلام صورة وإثبات حضورك بنجاح (${timeStr}).\nطلبك الآن قيد الاعتماد من الإدارة.`;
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
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_out',
    requested_date: requestedDate,
    description: action.description || 'تسجيل انصراف عبر تليجرام',
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return '✅ طلب انصرافك لهذا اليوم مسجل بالفعل وقيد المراجعة.';

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckOutAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return `✅ تم تسجيل طلب انصرافك بنجاح (${timeStr}).\nشكراً لجهودك اليوم!`;
}

const RIDER_ACTION_REPLIES = {
  vehicle: async ({ context, employee, today }) => ({ text: await vehicleReply(context.adminClient, employee.id, today) }),
  attendance: async ({ context, employee, today }) => ({ text: await attendanceReply(context.adminClient, employee.id, today) }),
  documents: async ({ context, employee, today }) => ({ text: await documentsReply(context.adminClient, employee.id, today) }),
  violations: ({ context, employee }) => violationReply(context.adminClient, employee.id),
  performance: async ({ context, employee }) => ({ text: await performanceReply(context.adminClient, employee.id) }),
  review: async ({ context, employee }) => ({ text: await reviewReply(context.adminClient, employee.id) }),
  ranking: async ({ context, employee, today }) => ({ text: await rankingReply(context.adminClient, employee.id, today) }),
  fault_help: async () => ({ text: 'أرسل صورة العطل، واكتب في وصف الصورة:\n/fault وصف العطل بالتفصيل' }),
  attendance_fix_help: async () => ({ text: 'اكتب الطلب بهذه الصيغة:\n/attendance_fix 2026-08-01 سبب التصحيح' }),
  iban_help: async () => ({ text: 'أرسل الآيبان بهذه الصيغة:\n/iban SA12345678901234567890123456\n\nتأكد أن الرقم يبدأ بـ SA ويتكون من 24 حرفاً.' }),
  check_in_prompt: async () => ({ text: '📸 لتسجيل الحضور:\nيرجى التقاط وإرسال صورتك الآن (سيلفي أو بمقر العمل).\n\n💡 نصيحة: يمكنك إرسال صورتك مباشرة في أي وقت وسيقوم البوت بتسجيل حضورك فوراً.' }),
  check_in_submit: async ({ context, employee, action, message }) => ({ text: await submitCheckIn(context, employee, action, message) }),
  check_out_submit: async ({ context, employee, action, message }) => ({ text: await submitCheckOut(context, employee, action, message) }),
  fault_submit: async ({ context, employee, action, message }) => ({ text: await submitFault(context, employee, action, message) }),
  attendance_fix_submit: async ({ context, employee, action, message }) => ({ text: await submitAttendanceFix(context, employee, action, message) }),
  iban_submit: async ({ context, employee, action, message }) => ({ text: await submitIban(context, employee, action, message) }),
};

export function replyForRiderSelfServiceAction(context, employee, action, message) {
  const actionReply = RIDER_ACTION_REPLIES[action.kind];
  if (!actionReply) return null;
  const scopedContext = { ...context, today: context.today ?? riyadhDate() };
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
  const match = /^violation_ack:([0-9a-f-]+)$/iu.exec(callbackQuery.data ?? '');
  if (!match || !UUID_PATTERN.test(match[1])) return { ignored: true };
  const violationId = match[1];
  if (!await riderOwnsViolation(context.adminClient, employee.id, violationId)) {
    await context.callBot('answerCallbackQuery', {
      callback_query_id: callbackQuery.id, text: 'المخالفة غير متاحة لهذا الحساب.', show_alert: true,
    });
    return { handled: true };
  }
  await recordViolationAcknowledgement(
    context, employee.id, violationId, callbackQuery.message?.message_id ?? null,
  );
  await context.callBot('answerCallbackQuery', {
    callback_query_id: callbackQuery.id,
    text: 'تم تسجيل اطلاعك على المخالفة.',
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

function employeeDocumentLines(employee, vehicle, today) {
  const candidates = [
    ['الإقامة', employee.residency_expiry],
    ['رخصة القيادة', employee.license_expiry],
    ['التأمين الصحي', employee.health_insurance_expiry],
    ['استمارة المركبة', vehicle?.registration_expiry],
    ['تأمين المركبة', vehicle?.insurance_expiry],
    ['تفويض المركبة', vehicle?.authorization_expiry],
  ];
  return candidates
    .filter(([, date]) => dueSoon(date, today))
    .map(([label, date]) => expiryLine(label, date, today));
}

function proactiveViolationMessage(violations) {
  const lines = ['⚠️ لديك مخالفات لم تسجل الاطلاع عليها:'];
  const buttons = [];
  violations.slice(0, 5).forEach((violation, index) => {
    lines.push('', `${index + 1}) ${formatNumber(violation.amount, 2)} ر.س — ${formatDate(violation.incident_date)}`);
    if (violation.note) lines.push(violation.note.slice(0, 200));
    buttons.push([{ text: `تم الاطلاع على المخالفة ${index + 1}`, callback_data: `violation_ack:${violation.id}` }]);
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
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, residency_expiry, license_expiry, health_insurance_expiry')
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

function alertMessagesForEmployee(employee, vehicle, violations, today) {
  const messages = [];
  const documentLines = employeeDocumentLines(employee, vehicle, today);
  if (documentLines.length) {
    messages.push({
      type: 'document_expiry',
      message: { text: ['⏰ تنبيه انتهاء مستندات', ...documentLines, '', 'راجع الإدارة لتحديث المستندات.'].join('\n') },
    });
  }
  if (violations.length) {
    messages.push({ type: 'unacknowledged_violations', message: proactiveViolationMessage(violations) });
  }
  return messages;
}

function pendingRiderAlerts(employees, vehicleByEmployee, violationsByEmployee, today) {
  const pendingAlerts = [];
  for (const employee of employees) {
    const messages = alertMessagesForEmployee(
      employee,
      vehicleByEmployee.get(employee.id),
      violationsByEmployee.get(employee.id) ?? [],
      today,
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
