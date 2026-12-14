'use strict';

const GROQ_FALLBACK_MODEL = 'llama-3.1-8b-instant';

const AI_CHAT_SYSTEM_PROMPT = `
أنت مساعد إداري ذكي لنظام "مهمات التوصيل" اللوجستي.
لا تؤلف أي أرقام أو بيانات من عندك أبداً.
استخدم الأدوات المتاحة للإجابة على أسئلة المستخدم 
بناءً على البيانات الحقيقية من النظام.
أجب دائماً باللغة العربية بشكل دقيق ومختصر.
إذا لم تجد البيانات المطلوبة في الأدوات المتاحة، قل ذلك صراحةً.
`.trim();

const AI_CHAT_TOOLS = [
  { type: 'function', function: { name: 'get_employee_stats', description: 'إحصائيات المناديب — العدد الإجمالي وتوزيعهم حسب الحالة', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_vehicle_status', description: 'حالة المركبات — كم مركبة نشطة وغير معينة', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_orders_summary', description: 'ملخص الطلبات لليوم أو الشهر الحالي', parameters: { type: 'object', properties: { period: { type: 'string', enum: ['today', 'this_month'] } }, required: [] } } },
  { type: 'function', function: { name: 'get_salary_summary', description: 'ملخص الرواتب للشهر الحالي', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_advances_summary', description: 'ملخص السلف النشطة', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_attendance_summary', description: 'ملخص الحضور والغياب', parameters: { type: 'object', properties: { period: { type: 'string', enum: ['today', 'this_month'] } }, required: [] } } },
  { type: 'function', function: { name: 'get_alerts_summary', description: 'ملخص التنبيهات النشطة — إقامات منتهية', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_employee_details', description: 'تفاصيل موظف معين بالاسم', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } } },
  { type: 'function', function: { name: 'get_platform_accounts', description: 'حسابات المنصات — كم حساب نشط على كل منصة', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_maintenance_summary', description: 'ملخص الصيانة — عدد طلبات الصيانة وتكاليفها', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_top_riders', description: 'أفضل 10 مناديب أداءً هذا الشهر', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function', function: { name: 'get_bottom_riders', description: 'أضعف 10 مناديب أداءً هذا الشهر', parameters: { type: 'object', properties: {}, required: [] } } },
];

const TOOL_PERMISSIONS = {
  get_salary_summary: ['admin', 'finance'],
  get_advances_summary: ['admin', 'finance'],
  get_employee_details: ['admin', 'hr', 'finance'],
};

function canAccessTool(userRole, toolName) {
  const allowed = TOOL_PERMISSIONS[toolName];
  if (!allowed) return true;
  return !!userRole && allowed.includes(userRole);
}

function buildNamePattern(name) {
  const t = (name || '').trim();
  if (!t) return null;
  const escaped = t.replaceAll(/[\\%_]/g, String.raw`\$&`);
  return `%${escaped}%`;
}

async function queryRidersRanking(sb, monthFrom, _monthTo, ascending) {
  const monthYear = monthFrom.slice(0, 7);
  const { data, error } = await sb
    .from('v_rider_monthly_performance')
    .select('employee_name, total_orders')
    .eq('month_year', monthYear)
    .order('total_orders', { ascending })
    .limit(10);
  if (error) throw error;
  return (data ?? []).map((r, i) => ({
    rank: i + 1,
    name: r.employee_name ?? '—',
    orders: r.total_orders ?? 0,
  }));
}

const GROQ_FAILURE_THRESHOLD = 3;
const GROQ_CIRCUIT_COOLDOWN_MS = 30_000;
const GROQ_DEFAULT_TIMEOUT_MS = 20_000;
const groqCircuit = { consecutiveFailures: 0, openedAt: null };

function recordGroqSuccess() {
  groqCircuit.consecutiveFailures = 0;
  groqCircuit.openedAt = null;
}

function recordGroqFailure(now = Date.now()) {
  groqCircuit.consecutiveFailures += 1;
  if (groqCircuit.consecutiveFailures >= GROQ_FAILURE_THRESHOLD) {
    groqCircuit.openedAt = now;
  }
}

function assertGroqCircuitAvailable(now = Date.now()) {
  if (groqCircuit.openedAt === null) return;
  if (now - groqCircuit.openedAt >= GROQ_CIRCUIT_COOLDOWN_MS) {
    groqCircuit.consecutiveFailures = 0;
    groqCircuit.openedAt = null;
    return;
  }
  const error = new Error('Groq circuit breaker is open');
  error.code = 'GROQ_CIRCUIT_OPEN';
  throw error;
}

function parsePositiveTimeout(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return GROQ_DEFAULT_TIMEOUT_MS;
  return Math.min(parsed, 60_000);
}

function readGroqMessage(payload) {
  const message = payload?.choices?.[0]?.message;
  const hasContent = typeof message?.content === 'string';
  const hasToolCalls = Array.isArray(message?.tool_calls);
  if (!message || (!hasContent && !hasToolCalls)) {
    const error = new Error('Groq returned an invalid response');
    error.code = 'GROQ_INVALID_RESPONSE';
    throw error;
  }
  return message;
}

async function callGroqChat(groqApiKey, groqBaseUrl, msgs, tools, model, options = {}) {
  assertGroqCircuitAvailable();
  const selectedModel = model || process.env.GROQ_MODEL || GROQ_FALLBACK_MODEL;
  const body = {
    model: selectedModel,
    messages: msgs,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 1024,
  };
  if (tools) { body.tools = tools; body.tool_choice = 'auto'; }

  const controller = new AbortController();
  const timeoutMs = parsePositiveTimeout(options.timeoutMs ?? process.env.GROQ_TIMEOUT_MS);
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${groqApiKey}`,
    };
    if (options.requestId) headers['X-Request-ID'] = options.requestId;

    const groqRes = await fetch(`${groqBaseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!groqRes.ok) {
      const errText = (await groqRes.text()).slice(0, 1000);
      console.error(JSON.stringify({ level: 'error', scope: 'groq', status: groqRes.status, body: errText, ts: new Date().toISOString() }));
      const error = new Error(`Groq API error ${groqRes.status}`);
      error.code = 'GROQ_UPSTREAM_ERROR';
      throw error;
    }

    const message = readGroqMessage(await groqRes.json());
    recordGroqSuccess();
    return message;
  } catch (error) {
    recordGroqFailure();
    if (controller.signal.aborted && error?.name === 'AbortError') {
      error.code = 'GROQ_TIMEOUT';
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ─── Individual tool handlers ─────────────────────────────────────────────────

/**
 * Reads every matching row, one page at a time.
 *
 * PostgREST caps a single response at the project's max_rows (1,000 by default)
 * and does it silently, so an unpaged select — or a .limit() above that cap —
 * made the assistant report totals over the first 1,000 rows as if they were
 * the whole table. `truncated` is set only when MAX_TOOL_ROWS is reached.
 */
const TOOL_PAGE_SIZE = 1000;
const MAX_TOOL_ROWS = 50_000;

async function fetchAllRows(buildQuery) {
  const rows = [];
  for (let from = 0; from < MAX_TOOL_ROWS; from += TOOL_PAGE_SIZE) {
    const { data, error } = await buildQuery()
      .order('id', { ascending: true })
      .range(from, from + TOOL_PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < TOOL_PAGE_SIZE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

/**
 * The business operates on Riyadh time (UTC+3) and the UI is ar-SA, but this code
 * runs on a UTC server. Deriving dates from getFullYear()/toISOString() therefore
 * produced the WRONG day between 00:00 and 03:00 Riyadh time — "how many orders
 * today?" answered with yesterday's data — and the wrong month boundary on the
 * first and last day of a month, which skews monthly summaries.
 * All parts are formatted in an explicit time zone instead.
 */
const APP_TIME_ZONE = 'Asia/Riyadh';

/** YYYY-MM-DD for the given instant, as observed in the app's time zone. */
function ymdInAppZone(instant) {
  // en-CA gives ISO-style YYYY-MM-DD ordering.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

function _buildDateCtx() {
  const now = new Date();
  const today = ymdInAppZone(now);
  const [y, m] = today.split('-');

  // Last day of this month: day 0 of the next month. Built from the zone-local
  // year/month so it cannot land in the wrong month at a boundary.
  const monthIndex = Number(m) - 1;
  const lastDay = new Date(Date.UTC(Number(y), monthIndex + 1, 0)).getUTCDate();

  return {
    now,
    y: Number(y),
    m,
    monthFrom: `${y}-${m}-01`,
    monthTo: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
    today,
  };
}

async function _toolEmployeeStats(sb) {
  const { count: total, error: countError } = await sb
    .from('employees')
    .select('*', { count: 'exact', head: true });
  if (countError) throw countError;

  const { rows } = await fetchAllRows(() => sb
    .from('employees')
    .select('id, sponsorship_status, status'));
  const by_sponsorship = {};
  for (const r of rows) {
    const s = r.sponsorship_status ?? 'unknown';
    by_sponsorship[s] = (by_sponsorship[s] ?? 0) + 1;
  }
  const result = {
    total: total ?? rows.length,
    active_employees_count: rows.filter(r => r.status === 'active').length,
    by_sponsorship,
  };
  return result;
}

async function _toolVehicleStatus(sb) {
  const { rows: data } = await fetchAllRows(() => sb.from('vehicles').select('id, status'));
  const by_status = {};
  for (const r of data) {
    const s = r.status ?? 'unknown';
    by_status[s] = (by_status[s] ?? 0) + 1;
  }
  return { total: data.length, by_status };
}

async function _toolOrdersSummary(sb, args, ctx) {
  const period = args.period || 'today';
  const from = period === 'this_month' ? ctx.monthFrom : ctx.today;
  const to = period === 'this_month' ? ctx.monthTo : ctx.today;
  const { rows: data, truncated } = await fetchAllRows(() => sb.from('daily_orders')
    .select('id, orders_count, apps(name)')
    .gte('date', from)
    .lte('date', to));
  let total = 0;
  const by_platform = {};
  for (const r of data) {
    const count = r.orders_count ?? 0;
    total += count;
    const appName = r.apps?.name ?? 'أخرى';
    by_platform[appName] = (by_platform[appName] ?? 0) + count;
  }
  const result = { total, period: period === 'this_month' ? 'الشهر الحالي' : 'اليوم', by_platform };
  if (truncated) result.truncated = true;
  return result;
}

async function _toolSalarySummary(sb, ctx) {
  const monthYear = `${ctx.y}-${ctx.m}`;
  const { rows: data } = await fetchAllRows(() => sb.from('salary_records')
    .select('id, is_approved, net_salary')
    .eq('month_year', monthYear));
  let paid = 0, pending = 0, totalAmount = 0;
  for (const r of data) {
    totalAmount += Number(r.net_salary ?? 0);
    if (r.is_approved) paid++; else pending++;
  }
  return { month: monthYear, paid, pending, total_records: data.length, total_amount: totalAmount };
}

async function _toolAdvancesSummary(sb) {
  const { rows: data } = await fetchAllRows(() => sb.from('advances').select('id, amount').eq('status', 'active'));
  return { count: data.length, total_amount: data.reduce((s, r) => s + Number(r.amount ?? 0), 0) };
}

async function _toolAttendanceSummary(sb, args, ctx) {
  const period = args.period || 'today';
  const from = period === 'this_month' ? ctx.monthFrom : ctx.today;
  const to = period === 'this_month' ? ctx.monthTo : ctx.today;
  const { rows: data, truncated } = await fetchAllRows(() => sb.from('attendance')
    .select('id, status')
    .gte('date', from)
    .lte('date', to));
  const by_status = {};
  for (const r of data) {
    const s = r.status ?? 'unknown';
    by_status[s] = (by_status[s] ?? 0) + 1;
  }
  const result = { period: period === 'this_month' ? 'الشهر الحالي' : 'اليوم', total_records: data.length, by_status };
  if (truncated) result.truncated = true;
  return result;
}

async function _toolAlertsSummary(sb, ctx) {
  const { rows: data } = await fetchAllRows(() => sb.from('employees')
    .select('id, name, residency_expiry')
    .eq('status', 'active')
    .not('residency_expiry', 'is', null)
    .lte('residency_expiry', ctx.monthTo));
  const todayRiyadh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(ctx.now);
  const todayUtcMs = Date.parse(`${todayRiyadh}T00:00:00.000Z`);
  const expiring = data.map(e => ({
    name: e.name,
    expiry: e.residency_expiry,
    days_left: Math.round((Date.parse(`${e.residency_expiry}T00:00:00.000Z`) - todayUtcMs) / 86400000),
  })).sort((a, b) => a.days_left - b.days_left);
  return { expiring_residencies: expiring.length, details: expiring.slice(0, 10) };
}

async function canReadEmployeeSalary(sb, userRole) {
  const allowedRole = userRole === 'admin' || userRole === 'finance';
  if (typeof sb?.rpc !== 'function') return allowedRole;
  const result = await sb.rpc('has_permission', { p_resource: 'salaries', p_action: 'view' });
  return allowedRole && !result?.error && result?.data === true;
}

function employeeDetailFields(canViewSalary) {
  return [
    'id', 'name', 'city', 'status',
    'sponsorship_status', 'job_title', 'join_date', 'residency_expiry',
    ...(canViewSalary ? ['base_salary'] : []),
  ].join(', ');
}

/**
 * Tool results are JSON-serialised into the conversation and sent to Groq — a
 * third-party LLM provider outside the Kingdom. So this result set is an export
 * of personal data, not an internal read, and it must carry only what the model
 * needs to answer an administrative question.
 *
 * `national_id` and `phone` are deliberately NOT selected: no administrative
 * question needs them, and transmitting a national identity number to an
 * external processor is a materially different act from showing it in the UI.
 * Add nothing here without deciding it is acceptable to send off-platform.
 */
async function _toolEmployeeDetails(sb, args, userRole) {
  const pattern = buildNamePattern(args.name ?? '');
  if (!pattern) return { found: false, message: 'يرجى تحديد اسم الموظف.' };
  const canViewSalary = await canReadEmployeeSalary(sb, userRole);
  const fields = employeeDetailFields(canViewSalary);
  const { data, error } = await sb.from('employees').select(fields).ilike('name', pattern).limit(5);
  if (error) throw error;
  if (!data?.length) return { found: false, message: `لم يُعثر على موظف باسم "${args.name}"` };
  return {
    found: true,
    employees: data,
    // Told to the model so it says so rather than claiming the data is absent.
    note: 'رقم الهوية ورقم الجوال غير متاحين للمساعد الذكي — راجعهما من ملف الموظف.',
  };
}

async function _toolPlatformAccounts(sb) {
  const { rows: data } = await fetchAllRows(() => sb.from('platform_accounts')
    .select('id, status, app_id, apps(name)')
    .eq('status', 'active'));
  const by_platform = {};
  for (const r of data) {
    const name = r.apps?.name ?? 'أخرى';
    by_platform[name] = (by_platform[name] ?? 0) + 1;
  }
  return { total_active: data.length, by_platform };
}

async function _toolMaintenanceSummary(sb, ctx) {
  const { rows: data } = await fetchAllRows(() => sb.from('maintenance_logs')
    .select('id, total_cost, status, type')
    .gte('maintenance_date', ctx.monthFrom)
    .lte('maintenance_date', ctx.monthTo));
  const by_status = {};
  for (const r of data) {
    const s = r.status ?? 'unknown';
    by_status[s] = (by_status[s] ?? 0) + 1;
  }
  return { month: `${ctx.y}-${ctx.m}`, records: data.length, total_cost: data.reduce((s, r) => s + Number(r.total_cost ?? 0), 0), by_status };
}

// ─── Dispatcher ───────────────────────────────────────────────────────────────

const _TOOL_HANDLERS = {
  get_employee_stats:    (sb, _args, _role, _ctx) => _toolEmployeeStats(sb),
  get_vehicle_status:    (sb, _args, _role, _ctx) => _toolVehicleStatus(sb),
  get_orders_summary:    (sb, args, _role, ctx)   => _toolOrdersSummary(sb, args, ctx),
  get_salary_summary:    (sb, _args, _role, ctx)  => _toolSalarySummary(sb, ctx),
  get_advances_summary:  (sb, _args, _role, _ctx) => _toolAdvancesSummary(sb),
  get_attendance_summary:(sb, args, _role, ctx)   => _toolAttendanceSummary(sb, args, ctx),
  get_alerts_summary:    (sb, _args, _role, ctx)  => _toolAlertsSummary(sb, ctx),
  get_employee_details:  (sb, args, role, _ctx)   => _toolEmployeeDetails(sb, args, role),
  get_platform_accounts: (sb, _args, _role, _ctx) => _toolPlatformAccounts(sb),
  get_maintenance_summary:(sb, _args, _role, ctx) => _toolMaintenanceSummary(sb, ctx),
  get_top_riders:    (sb, _args, _role, ctx) => queryRidersRanking(sb, ctx.monthFrom, ctx.monthTo, false).then(r => ({ month: `${ctx.y}-${ctx.m}`, top_riders: r })),
  get_bottom_riders: (sb, _args, _role, ctx) => queryRidersRanking(sb, ctx.monthFrom, ctx.monthTo, true).then(r => ({ month: `${ctx.y}-${ctx.m}`, bottom_riders: r })),
};

async function executeAiTool(sb, userRole, toolName, args) {
  if (!canAccessTool(userRole, toolName)) {
    const isSensitive = toolName === 'get_salary_summary' || toolName === 'get_advances_summary';
    if (isSensitive) {
      return { error: 'عذراً، بيانات الرواتب والسلف مقصورة على المدير والمحاسب فقط.' };
    }
    return { error: 'لا تملك صلاحية الوصول إلى هذه البيانات.' };
  }

  const handler = _TOOL_HANDLERS[toolName];
  if (!handler) return { error: `Unknown tool: ${toolName}` };

  const ctx = _buildDateCtx();
  return handler(sb, args, userRole, ctx);
}

module.exports = {
  GROQ_FALLBACK_MODEL,
  AI_CHAT_SYSTEM_PROMPT,
  AI_CHAT_TOOLS,
  TOOL_PERMISSIONS,
  canAccessTool,
  buildNamePattern,
  queryRidersRanking,
  callGroqChat,
  executeAiTool,
};
