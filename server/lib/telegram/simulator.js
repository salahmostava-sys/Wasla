import { resolveTelegramLocale } from './core/locale.js';
import { riderKeyboard } from './core/riderMenu.js';
import { formatOrderReply, menuText, parseRiderAction, readRiderFigures } from './rider/orders.js';
import { replyForRiderSelfServiceAction } from './rider/replies.js';
import { hasEffectiveWaslaPermission } from './actors.js';

const SCREEN_REQUIRED_MODULE = Object.freeze({
  orders_latest: 'orders',
  orders_month: 'orders',
  orders_target: 'orders',
  profile: 'employees',
  documents: 'employees',
  attendance: 'attendance',
  vehicle: 'vehicles',
  violations: 'violation_resolver',
  performance: 'dashboard',
  review: 'dashboard',
  ranking: 'dashboard',
  my_requests: 'settings',
});

const SCREEN_TEXT = Object.freeze({
  menu: '/menu',
  orders_latest: '/orders',
  orders_month: '/month',
  orders_target: '/target',
});

const SAFE_ACTION_BY_SCREEN = Object.freeze({
  profile: 'profile', attendance: 'attendance', vehicle: 'vehicle', documents: 'documents',
  violations: 'violations', performance: 'performance', review: 'review', ranking: 'ranking',
  my_requests: 'my_requests', request_update: 'request_update', check_in: 'check_in_prompt',
  fault: 'fault_help', attendance_fix: 'attendance_fix_help', iban: 'iban_help',
  name_change: 'name_change_help', phone_change: 'phone_change_help', language_change: 'language_change_help',
  document_update_id: 'document_update_id_help', document_update_iqama: 'document_update_iqama_help',
  document_update_license: 'document_update_license_help', document_update_personal: 'document_update_personal_help',
});

const simulationOnlyText = (locale) => locale === 'en'
  ? 'Simulation — no action will be submitted.'
  : 'محاكاة — لن يتم إرسال أي إجراء.';

const SIMULATION_ONLY_SCREEN_COPY = Object.freeze({
  salary_slip_resend: {
    ar: 'معاينة إعادة إرسال قسيمة الراتب فقط. لن تُرسل أي قسيمة فعلية.',
    en: 'Salary-slip resend preview only. No real salary slip will be sent.',
  },
  campaign_response: {
    ar: 'معاينة استجابة الحملة فقط. لن يُرسل أو يُعتمد أي تحديث فعلي.',
    en: 'Campaign-response preview only. No real update will be submitted or approved.',
  },
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

async function shouldMaskSimulation(adminClient, actorUserId, screen) {
  let maskSensitive = false;
  if (actorUserId) {
    const requiredModule = SCREEN_REQUIRED_MODULE[screen] ?? 'employees';
    const allowed = await hasEffectiveWaslaPermission(adminClient, actorUserId, {
      key: requiredModule,
      field: 'can_view',
    });
    if (!allowed) {
      const error = new Error(`Missing view permission for simulator screen (${requiredModule})`);
      error.status = 403;
      throw error;
    }
    if (screen === 'profile') {
      const canEditEmployees = await hasEffectiveWaslaPermission(adminClient, actorUserId, {
        key: 'employees',
        field: 'can_edit',
      });
      maskSensitive = !canEditEmployees;
    }
  }
  return maskSensitive;
}

async function readSimulationEmployee(adminClient, employeeId) {
  const result = await adminClient.from('employees')
    .select('id, name, preferred_language, status, telegram_notifications_enabled')
    .eq('id', employeeId).maybeSingle();
  if (result.error) throw new Error(result.error.message);
  if (!result.data) {
    const error = new Error('Employee not found');
    error.status = 404;
    throw error;
  }
  const employee = result.data;
  return employee;
}

function simulationOrderText(figures, action, locale) {
  return figures.row && figures.reportDate
    ? formatOrderReply(action, figures.row, figures.reportDate, locale)
    : (locale === 'en' ? 'No order data is available.' : 'لا توجد بيانات طلبات متاحة.');
}

async function simulateSafeAction(adminClient, employee, screen, locale, maskSensitive) {
  const reply = await replyForRiderSelfServiceAction({
    adminClient, locale, chatId: null, settings: {}, maskSensitive,
    sendMessage: () => { throw new Error('Simulation cannot send Telegram messages'); },
    callBot: () => { throw new Error('Simulation cannot call Telegram'); },
  }, employee, { kind: SAFE_ACTION_BY_SCREEN[screen] }, {});
  return `${reply?.text ?? simulationOnlyText(locale)}\n\n${simulationOnlyText(locale)}`;
}

async function simulateScreen(adminClient, employee, screen, locale, maskSensitive) {
  let text = menuText(employee.name, locale);
  const dataAsOf = null;
  if (SCREEN_TEXT[screen]) {
    const action = parseRiderAction(SCREEN_TEXT[screen]);
    if (action.kind !== 'menu') {
      const figures = await readRiderFigures(adminClient, employee.id, null);
      return { text: simulationOrderText(figures, action, locale), dataAsOf: figures.reportDate };
    }
  }
  if (screen === 'check_out') text = simulationOnlyText(locale);
  else if (SIMULATION_ONLY_SCREEN_COPY[screen]) {
    text = `${SIMULATION_ONLY_SCREEN_COPY[screen][locale]}\n\n${simulationOnlyText(locale)}`;
  } else {
    text = await simulateOptionalAction(adminClient, employee, screen, locale, maskSensitive, text);
  }
  return { text, dataAsOf };
}

function simulateOptionalAction(adminClient, employee, screen, locale, maskSensitive, fallback) {
  return SAFE_ACTION_BY_SCREEN[screen] ? simulateSafeAction(adminClient, employee, screen, locale, maskSensitive) : fallback;
}

/** Read-only rider preview. It never invokes a mutation handler or Telegram API. */
export async function simulateRider(adminClient, { employeeId, locale: requestedLocale, screen = 'menu', actorUserId = null }) {
  if (!employeeId || !UUID_RE.test(employeeId)) {
    const error = new Error('A valid employee ID is required');
    error.status = 400;
    throw error;
  }
  const maskSensitive = await shouldMaskSimulation(adminClient, actorUserId, screen);
  const employee = await readSimulationEmployee(adminClient, employeeId);
  const locale = requestedLocale ?? resolveTelegramLocale({ employeePreferredLanguage: employee.preferred_language });
  const { text, dataAsOf } = await simulateScreen(adminClient, employee, screen, locale, maskSensitive);
  return {
    simulated: true,
    read_only: true,
    employee: { id: employee.id, name: employee.name, status: employee.status },
    locale,
    screen,
    text,
    keyboard: riderKeyboard(locale),
    data_as_of: dataAsOf,
  };
}
