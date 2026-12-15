import { createRequire } from 'node:module';
import { parseFuelMatrix, buildFuelImportRows, buildDailyLookup } from '../../shared/fuelImportCore.js';
import { downloadTelegramFile, sendTelegramMessage } from './telegram/core/client.js';
import { authorizeRiderScope, TelegramAuthorizationError } from './telegram/core/authorization.js';
import { TELEGRAM_BOT_ROLE_RIDER } from './telegram/core/botRoles.js';
import { riyadhMonth } from './telegram/core/time.js';

const require = createRequire(import.meta.url);
const { getErrorMessage, logError } = require('../../api/_lib.js');
const { Workbook } = require('exceljs');

// Telegram bot API caps file downloads at ~20MB for bots without a
// self-hosted Bot API server.
const MAX_TELEGRAM_FILE_BYTES = 20 * 1024 * 1024;
const PENDING_IMPORT_TTL_MINUTES = 15;
const PAGE_SIZE = 500;

const METRIC_LABELS = { km: 'كيلومترات', fuel: 'بنزين' };

const pad2 = (value) => String(value).padStart(2, '0');

function isRealCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function riyadhYearMonth(now = new Date()) {
  const [year, month] = riyadhMonth(now).split('-').map(Number);
  return { year, month };
}

function monthsBetween(a, b) {
  return (a.year * 12 + (a.month - 1)) - (b.year * 12 + (b.month - 1));
}

/** Rejects dates more than 2 months from the current Riyadh month, to catch typos rather than importing to a wildly wrong period. */
function isWithinSaneRange(year, month, now) {
  return Math.abs(monthsBetween({ year, month }, riyadhYearMonth(now))) <= 2;
}

// -----------------------------------------------------------------------------
// Command parsing: `/import_km <YYYY-MM|YYYY-MM-DD>` and `/import_fuel <...>`
// -----------------------------------------------------------------------------

const IMPORT_COMMAND_PATTERN = /^\/(import_km|import_fuel)(?:@\w+)?(?:\s+(\S+))?/u;

/** Parses an admin-group message's text as an import command. Returns null if it isn't one. */
function parseImportCommandText(text) {
  const match = (text ?? '').trim().match(IMPORT_COMMAND_PATTERN);
  if (!match) return null;
  const metric = match[1] === 'import_km' ? 'km' : 'fuel';
  const dateToken = match[2];
  if (!dateToken) return { metric, error: 'missing_date' };

  const dayMatch = dateToken.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (dayMatch) {
    const year = Number(dayMatch[1]);
    const month = Number(dayMatch[2]);
    const day = Number(dayMatch[3]);
    if (!isRealCalendarDate(year, month, day)) return { metric, error: 'invalid_date' };
    return { metric, year, month, day };
  }

  const monthMatch = dateToken.match(/^(\d{4})-(\d{2})$/u);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = Number(monthMatch[2]);
    if (month < 1 || month > 12) return { metric, error: 'invalid_date' };
    return { metric, year, month, day: null };
  }

  return { metric, error: 'invalid_date' };
}

function periodLabel({ year, month, day }) {
  return day ? `${year}-${pad2(month)}-${pad2(day)}` : `${year}-${pad2(month)}`;
}

/** True for a spreadsheet document, the only kind the admin upload handler acts on. */
export function isFuelImportDocument(document) {
  return /\.(xlsx|xls)$/iu.test(document?.file_name ?? '');
}

/**
 * Handles `/import_km` / `/import_fuel`: stores what the upcoming file upload
 * should be treated as, since each webhook call is a stateless HTTP request
 * and can't otherwise remember what this command said by the time the
 * document arrives.
 */
export async function handleAdminImportCommand({ adminClient, botToken, chatId, fetchImpl }, text) {
  const parsed = parseImportCommandText(text);
  if (!parsed) return null;

  const send = (message) => sendTelegramMessage(botToken, chatId, message, { fetchImpl });

  if (parsed.error === 'missing_date') {
    await send('❗ حدد الشهر أو اليوم مع الأمر، مثال:\n/import_km 2026-07\n/import_km 2026-07-15');
    return { handled: true };
  }
  if (parsed.error === 'invalid_date') {
    await send('❗ صيغة التاريخ غير صحيحة. استخدم YYYY-MM لشهر كامل أو YYYY-MM-DD لليوم فقط.');
    return { handled: true };
  }
  if (!isWithinSaneRange(parsed.year, parsed.month)) {
    await send('❗ التاريخ بعيد جداً عن الشهر الحالي. تأكد من كتابته صحيحاً.');
    return { handled: true };
  }

  const expiresAt = new Date(Date.now() + PENDING_IMPORT_TTL_MINUTES * 60_000).toISOString();
  const { error } = await adminClient.from('telegram_pending_fuel_imports').upsert({
    telegram_chat_id: chatId,
    metric: parsed.metric,
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
    expires_at: expiresAt,
  }, { onConflict: 'telegram_chat_id' });

  if (error) {
    logError('Telegram fuel import: failed to store pending import', { chat_id: String(chatId), error: error.message });
    await send('⚠️ تعذر تسجيل الأمر حالياً. حاول مرة أخرى.');
    return { handled: true };
  }

  await send(`✅ جاهز لاستقبال ملف ${METRIC_LABELS[parsed.metric]} لـ ${periodLabel(parsed)}.\nارفع ملف الإكسيل الآن.`);
  return { handled: true };
}

// -----------------------------------------------------------------------------
// Downloading the uploaded file
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Employees + vehicle-assignment history (server-side equivalents of
// frontend/services/employeeService.ts + fuelService.ts, using the admin
// client instead of the browser client).
// -----------------------------------------------------------------------------

// Mirrors frontend/shared/lib/employeeVisibility.ts's `isEmployeeExcluded` —
// riders hidden from the browser's fuel importer stay hidden from the bot's.
// Note: the frontend mirror named above now mirrors a rule that this file delegates
// to authorizeRiderScope; keep the two in step when either changes.
// Account state is the rider rule in authorizeRiderScope (the one eligibility seam);
// only the inventory job title is specific to this roster.
const ROSTER_BOT = Object.freeze({ role: TELEGRAM_BOT_ROLE_RIDER });
const INVENTORY_JOB_TITLE_KEYWORDS = ['مخزون', 'مستودع', 'inventory', 'warehouse'];

function isInventoryJobTitle(jobTitle) {
  if (!jobTitle) return false;
  const normalized = jobTitle.toLowerCase();
  return INVENTORY_JOB_TITLE_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

function isRiderEligibleForRoster(employee) {
  try {
    // The Telegram opt-out is a chat preference, not a reason to leave the roster.
    authorizeRiderScope(ROSTER_BOT, { employee }, { requireTelegramEnabled: false });
    return true;
  } catch (error) {
    if (error instanceof TelegramAuthorizationError) return false;
    throw error;
  }
}

export function isEmployeeExcludedFromImport(employee) {
  return !isRiderEligibleForRoster(employee) || isInventoryJobTitle(employee.job_title);
}

async function paginate(fetchPage) {
  const rows = [];
  let from = 0;
  while (true) {
    const page = await fetchPage(from, from + PAGE_SIZE - 1);
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

async function readActiveEmployeesWithVehicle(adminClient) {
  const employees = await paginate(async (from, to) => {
    const { data, error } = await adminClient
      .from('employees')
      .select('id, name, sponsorship_status, probation_end_date, status, job_title')
      .order('name')
      .range(from, to);
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data : [];
  });

  const activeAssignments = await paginate(async (from, to) => {
    const { data, error } = await adminClient
      .from('vehicle_assignments')
      .select('employee_id, vehicles(plate_number)')
      .is('end_date', null)
      .order('start_date', { ascending: false })
      .order('employee_id')
      .range(from, to);
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data : [];
  });

  const vehicleByEmployee = new Map();
  activeAssignments.forEach((row) => {
    if (vehicleByEmployee.has(row.employee_id) || !row.vehicles) return;
    vehicleByEmployee.set(row.employee_id, { plate_number: row.vehicles.plate_number });
  });

  return employees
    .filter((employee) => !isEmployeeExcludedFromImport(employee))
    .map((employee) => ({
      id: employee.id,
      name: employee.name,
      vehicle: vehicleByEmployee.get(employee.id) ?? null,
    }));
}

/**
 * Every vehicle assignment overlapping the given month — see fuelService.getVehicleAssignmentHistory
 * for why "overlapping", not just "currently active". Carries both the Arabic and English plate —
 * an admin uploading a GPS/fuel-card export via Telegram typically identifies plates in English.
 */
async function readVehicleAssignmentHistory(adminClient, monthStart, monthEnd) {
  const rows = await paginate(async (from, to) => {
    const { data, error } = await adminClient
      .from('vehicle_assignments')
      .select('employee_id, start_date, end_date, vehicles(plate_number, plate_number_en)')
      .lte('start_date', monthEnd)
      .or(`end_date.is.null,end_date.gte.${monthStart}`)
      .order('start_date')
      .order('employee_id')
      .range(from, to);
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data : [];
  });

  return rows.map((row) => ({
    employee_id: row.employee_id,
    start_date: row.start_date,
    end_date: row.end_date,
    plate_number: row.vehicles?.plate_number ?? '',
    plate_number_en: row.vehicles?.plate_number_en ?? null,
  }));
}

/** Existing daily rows for exactly the dates about to be imported, so the other metric (km vs fuel) isn't zeroed out. */
async function readDailyMileageForDates(adminClient, minDate, maxDate) {
  return paginate(async (from, to) => {
    const { data, error } = await adminClient
      .from('vehicle_mileage_daily')
      .select('employee_id, date, km_total, fuel_cost')
      .gte('date', minDate)
      .lte('date', maxDate)
      .order('date')
      .order('employee_id')
      .range(from, to);
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data : [];
  });
}

/** Server-side equivalent of frontend/services/fuelService.ts's bulkUpsertDailyMileage, using the admin client. */
async function bulkUpsertDailyMileageServer(adminClient, rows, chunkSize = 200) {
  let saved = 0;
  const failed = [];

  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await adminClient.from('vehicle_mileage_daily').upsert(chunk, { onConflict: 'employee_id,date' });
    if (!error) {
      saved += chunk.length;
      continue;
    }
    for (const row of chunk) {
      const { error: rowError } = await adminClient.from('vehicle_mileage_daily').upsert(row, { onConflict: 'employee_id,date' });
      if (rowError) failed.push({ row, error: rowError.message });
      else saved += 1;
    }
  }

  return { saved, failed };
}

// -----------------------------------------------------------------------------
// Reporting back to the admin
// -----------------------------------------------------------------------------

function truncateList(items, limit = 20) {
  if (items.length <= limit) return items;
  return [...items.slice(0, limit), `و ${items.length - limit} أخرى`];
}

function buildParseFailureMessage(result, dayArr) {
  if (result.code === 'header_mismatch') {
    return `❗ هيكل الملف غير صحيح. عدد الأعمدة المتوقع: ${result.detail.expected}، والموجود: ${result.detail.actual}.`
      + ` تأكد من استخدام القالب الصحيح لهذه الفترة (${dayArr.length} يوم).`;
  }
  if (result.code === 'no_rows') {
    return '❗ الملف لا يحتوي على أسماء مناديب أو أرقام لوحات في أول عمودين.';
  }
  return '❗ الملف فارغ أو لا يحتوي على صف عناوين وصف بيانات واحد على الأقل.';
}

function buildFuelImportReport({ metric, period, fileName, saved, failed, unmatched, plateDayErrors }) {
  const lines = [
    `📥 استيراد ${METRIC_LABELS[metric]} — ${period}`,
    `📄 الملف: ${fileName}`,
    `✅ تم الحفظ: ${saved}`,
  ];
  if (failed.length > 0) {
    lines.push(`⚠️ فشل الحفظ: ${failed.length}`);
  }
  if (unmatched.length > 0) {
    lines.push(`❓ أسماء غير معروفة (${unmatched.length}): ${truncateList(unmatched.map((u) => u.name)).join('، ')}`);
    lines.push('صحّح الأسماء ثم أعد الأمر والرفع، أو استخدم صفحة الوقود في الموقع لحل الأسماء المتبقية يدوياً.');
  }
  if (plateDayErrors.length > 0) {
    const list = truncateList(plateDayErrors.map((e) => `صف ${e.row} اليوم ${e.day} — لوحة ${e.plate}`));
    lines.push(`🚫 أيام لوحات غير محلولة (${plateDayErrors.length}): ${list.join('، ')}`);
  }
  return lines.join('\n');
}

// -----------------------------------------------------------------------------
// Document handling
// -----------------------------------------------------------------------------

async function readPendingFuelImport(adminClient, chatId, send) {
  const nowIso = new Date().toISOString();
  const { data: pending, error: pendingError } = await adminClient
    .from('telegram_pending_fuel_imports')
    .select('*')
    .eq('telegram_chat_id', chatId)
    .gte('expires_at', nowIso)
    .maybeSingle();

  if (pendingError) {
    logError('Telegram fuel import: failed to read pending import', { chat_id: String(chatId), error: pendingError.message });
    await send('⚠️ تعذر معالجة الملف حالياً. حاول مرة أخرى.');
    return null;
  }
  if (!pending) {
    await send('❗ أرسل الأمر أولاً لتحديد نوع البيانات والتاريخ، مثال:\n/import_km 2026-07\nثم ارفع الملف.');
    return null;
  }
  return pending;
}

async function loadFuelWorkbook(botToken, document, fetchImpl, chatId, send) {
  let buffer;
  try {
    buffer = Buffer.from((await downloadTelegramFile(botToken, document.file_id, { fetchImpl })).bytes);
  } catch (error) {
    logError('Telegram fuel import: file download failed', { chat_id: String(chatId), error: getErrorMessage(error) });
    await send('⚠️ تعذر تنزيل الملف من تيليجرام. حاول رفعه مرة أخرى.');
    return null;
  }

  let workbook;
  try {
    workbook = new Workbook();
    await workbook.xlsx.load(buffer);
  } catch {
    await send('❗ تعذر قراءة الملف. تأكد أنه ملف إكسيل صالح (.xlsx).');
    return null;
  }
  if (!workbook.worksheets?.length) {
    await send('❗ الملف لا يحتوي على أي ورقة عمل.');
    return null;
  }
  return workbook;
}

async function applyFuelWorkbook(adminClient, chatId, workbook, pending, dayArr, fileName, send) {
  const { metric, year, month } = pending;
  // Consume the pending row once the workbook has been downloaded and loaded, so
  // transient Telegram download failures keep the pending command alive for retry.
  const consumeRes = await adminClient
    .from('telegram_pending_fuel_imports')
    .delete()
    .eq('telegram_chat_id', chatId)
    .select('telegram_chat_id')
    .maybeSingle();
  if (consumeRes.error) {
    logError('Telegram fuel import: failed to consume pending import', { chat_id: String(chatId), error: consumeRes.error.message });
  }
  const worksheet = workbook.worksheets[0];
  const matrix = worksheet.getSheetValues()
    ?.slice(1)
    .map((row) => (Array.isArray(row) ? row : []))
    ?? [];

  const monthStart = `${year}-${pad2(month)}-01`;
  const monthEnd = `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`;

  const [employees, assignmentHistory] = await Promise.all([
    readActiveEmployeesWithVehicle(adminClient),
    readVehicleAssignmentHistory(adminClient, monthStart, monthEnd),
  ]);

  const parsed = parseFuelMatrix({ matrix, dayArr, year, month, employees, assignmentHistory });
  if (!parsed.ok) {
    await send(buildParseFailureMessage(parsed, dayArr));
    return { handled: true };
  }

  const nameMapping = new Map();
  parsed.matched.forEach((value, name) => nameMapping.set(name, value.id));

  const importDates = dayArr.map((d) => `${year}-${pad2(month)}-${pad2(d)}`);
  const dailyRows = await readDailyMileageForDates(adminClient, importDates[0], importDates[importDates.length - 1]);
  const dailyLookup = buildDailyLookup(dailyRows);

  const rows = buildFuelImportRows({
    matrixByName: parsed.matrixByName,
    nameMapping,
    plateResolvedCells: parsed.plateResolvedCells,
    metric,
    year,
    month,
    dailyLookup,
  });

  const { saved, failed } = await bulkUpsertDailyMileageServer(adminClient, rows);

  await send(buildFuelImportReport({
    metric,
    period: periodLabel(pending),
    fileName,
    saved,
    failed,
    unmatched: parsed.unmatched,
    plateDayErrors: parsed.plateDayErrors,
  }));
  return { handled: true };
}

async function validateFuelDocument(message, botToken, chatId, fetchImpl) {
  const document = message.document;
  const fileName = document.file_name ?? 'ملف بدون اسم';
  if (!isFuelImportDocument(document)) {
    return null;
  }

  const send = (text) => sendTelegramMessage(botToken, chatId, text, { fetchImpl });

  if (typeof document.file_size === 'number' && document.file_size > MAX_TELEGRAM_FILE_BYTES) {
    await send('⚠️ الملف أكبر من الحد المسموح لتنزيله (٢٠ ميجابايت تقريباً). قسّم الملف أو أرسل نسخة أصغر.');
    return null;
  }
  return { document, fileName, send };
}

function importDays({ year, month, day }) {
  return day ? [day] : Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1);
}

/**
 * Handles an `.xlsx`/`.xls` document uploaded to the admin group. Any other
 * document is ignored silently (same as today's "unrecognised admin-group
 * upload" behavior) — the command + pending-row gate is what stops an
 * unrelated spreadsheet from being auto-imported, not the extension check.
 */
export async function handleAdminFuelDocumentUpload({ adminClient, botToken, chatId, fetchImpl }, message) {
  const upload = await validateFuelDocument(message, botToken, chatId, fetchImpl);
  if (!upload) return { handled: true };
  const { document, fileName, send } = upload;

  const pending = await readPendingFuelImport(adminClient, chatId, send);
  if (!pending) return { handled: true };

  const dayArr = importDays(pending);

  const workbook = await loadFuelWorkbook(botToken, document, fetchImpl, chatId, send);
  if (!workbook) return { handled: true };
  return applyFuelWorkbook(adminClient, chatId, workbook, pending, dayArr, fileName, send);
}
