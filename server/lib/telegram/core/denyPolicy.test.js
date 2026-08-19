/**
 * The operations group must never be able to print payroll (§22).
 *
 * Tested from every direction the group can be addressed from: a typed command, a
 * hand-crafted callback payload, an Arabic spelling, a capability id, and an
 * assembled response row that happens to carry a salary column.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAYROLL_EMPLOYEE_COLUMNS,
  TelegramDeniedError,
  assertCapabilityAllowed,
  assertNoPayrollFields,
  assertOperationsRequestAllowed,
  isDeniedCapability,
  isPayrollSensitiveText,
  normalizeDenyText,
} from './denyPolicy.js';

const deniedText = (input) => {
  try {
    assertOperationsRequestAllowed('operations', { commandText: input });
    return false;
  } catch (error) {
    return error instanceof TelegramDeniedError && error.reason === 'payroll_denied';
  }
};

const deniedCallback = (input) => {
  try {
    assertOperationsRequestAllowed('operations', { callbackData: input });
    return false;
  } catch (error) {
    return error instanceof TelegramDeniedError;
  }
};

// ── Commands ─────────────────────────────────────────────────────────────────

test('/salary and /payroll are refused in the operations group', () => {
  assert.ok(deniedText('/salary'));
  assert.ok(deniedText('/payroll'));
});

test('every payroll command variant is refused', () => {
  const attempts = [
    '/salary', '/salaries', '/payroll', '/payslip', '/pay_slip', '/wages',
    '/salary 2026-08', '/salary@wasla_ops_bot', '/SALARY', '/Payroll',
    '/salary-report', '/salary_report', '/salary.report', '/salary:list',
    '/pay_roll', '/salary-slip', '/salary slip', '/salary_slip',
    '/base_salary', '/salary_scheme', '/salary_calculation', '/net_pay',
    '/gross_salary', '/net_salary', '/monthly_salary', '/payroll_total',
  ];
  for (const attempt of attempts) {
    assert.ok(deniedText(attempt), `${attempt} must be refused`);
  }
});

test('Arabic payroll requests are refused', () => {
  const attempts = [
    'راتب أحمد', 'الراتب', 'كشف رواتب', 'الرواتب', 'مرتب المندوب',
    'مسير الرواتب', 'الراتب الأساسي', 'إجمالي الراتب',
    'صافي الراتب', 'قسيمة الراتب',
  ];
  for (const attempt of attempts) {
    assert.ok(deniedText(attempt), `${attempt} must be refused`);
  }
});

test('Arabic orthographic variants of the same word are refused alike', () => {
  // Hamza forms, ta marbuta, diacritics and tatweel must not be a way around the
  // list: these all read as the same word to a human.
  for (const attempt of ['الرواتب', 'الروأتب', 'الرَواتب', 'الروا_تب'.replace('_', ''), 'راتـب', 'أجر', 'اجر']) {
    assert.ok(deniedText(attempt), `${attempt} must be refused`);
  }
});

test('a crafted callback payload cannot reach payroll', () => {
  const attempts = [
    'finance:salary:list',
    'req:approve:salary:123',
    'ops:payroll:2026-08',
    'menu:الرواتب',
    'x:salary_amount:1',
  ];
  for (const attempt of attempts) {
    assert.ok(deniedCallback(attempt), `${attempt} must be refused`);
  }
});

test('IBAN terms are not classified as payroll text', () => {
  for (const allowed of ['IBAN', 'iban', 'bank_account', 'employee_iban', 'تحديث الآيبان']) {
    assert.equal(deniedText(allowed), false, `${allowed} requires action authorization, not payroll deny`);
  }
});

test('Unicode and separator payroll bypasses are refused', () => {
  const attempts = [
    'pay_roll',
    'sa\u200blary',
    'sa\u200clary',
    'sa\u200dlary',
    'sa\ufefflary',
    'sal\u0301ary',
    'ｓａｌａｒｙ',
    'salary-slip',
    'salary slip',
    'الروأتب',
    'الرَّوَاتِب',
  ];
  for (const attempt of attempts) {
    assert.ok(deniedText(attempt), `${JSON.stringify(attempt)} must be refused`);
  }
});

test('ordinary operations commands are not refused', () => {
  const allowed = [
    '/stats', '/pending', '/riders', '/find أحمد', '/find 2456789012',
    '/attendance', '/orders', '/vehicles', '/expiries', '/import_fuel',
    'ملخص اليوم', 'الطلبات المعلقة', 'المندوبين النشطين', 'بحث عن مندوب',
    'إقامة', 'رخصة القيادة', 'تأمين صحي',
  ];
  for (const attempt of allowed) {
    assert.equal(deniedText(attempt), false, `${attempt} must be allowed`);
  }
});

test('empty and non-string input is not treated as a payroll request', () => {
  for (const input of ['', '   ', null, undefined, 0, {}, []]) {
    assert.equal(isPayrollSensitiveText(input), false);
  }
});

// ── Boundary-aware matching: the confirmed false positives ───────────────────

test('an unrelated word that merely contains a payroll term is allowed', () => {
  // The four regressions found in review. Each was denied by the previous
  // separator-stripping substring rule: `wage` ⊂ `sewage`, the letters of `اجر`
  // ⊂ `تاجر` and `مهاجر`, and `مسير` ⊂ `مسيرة` once ة folds to ه.
  for (const allowed of ['sewage', 'تاجر', 'مهاجر', 'مسيرة الموظف']) {
    assert.equal(isPayrollSensitiveText(allowed), false, `${allowed} is an ordinary word`);
    assert.equal(deniedText(allowed), false, `${allowed} must not be refused in the group`);
  }
});

test('payroll terms match whole tokens, not fragments inside longer words', () => {
  // Deliberately wider than the four reported strings: the fix has to be a matching
  // RULE, not four special cases. Every entry here carries the letters of a listed
  // term inside an unrelated word.
  const allowed = [
    // English `wage` / `salary` / `pay` fragments.
    'sewage', 'sewage treatment plant', 'swage', 'wagon', 'message', 'passage',
    'usage', 'language', 'baggage', 'assalary', 'salarybot', 'getsalary',
    // Arabic `اجر` (wage) fragments — merchant, migrant, trade.
    'تاجر', 'التاجر', 'تجارة', 'مهاجر', 'مهاجرون', 'المهاجرين',
    // Arabic `مسير` (payroll register) vs `مسيرة` (procession / career path).
    'مسيرة', 'مسيره', 'مسيرة العمل', 'مسيرة الموظف',
  ];
  for (const attempt of allowed) {
    assert.equal(isPayrollSensitiveText(attempt), false, `${attempt} must be allowed`);
  }
});

test('Arabic clitics on a payroll noun are still refused', () => {
  // The affix forms are enumerated deliberately, so the ones that really do attach
  // to Arabic nouns must keep matching — otherwise the false-positive fix would
  // have bought precision by giving up the actual protection.
  const denied = [
    'راتب', 'الراتب', 'راتبي', 'راتبه', 'راتبها', 'راتبهم', 'رواتب', 'الرواتب',
    'والرواتب', 'للرواتب', 'بالرواتب', 'مرتبات', 'الاجر', 'اجور',
  ];
  for (const attempt of denied) {
    assert.ok(isPayrollSensitiveText(attempt), `${attempt} must be refused`);
  }
});

test('multi-word payroll phrases are matched as contiguous phrases', () => {
  assert.ok(deniedText('مسير رواتب'));
  assert.ok(deniedText('مسير الرواتب'));
  assert.ok(deniedText('كشف راتب'));
  // `مسير` alone is not a term — it is a prefix of an ordinary word — and the
  // phrase must not match with unrelated words spliced between its parts.
  assert.equal(isPayrollSensitiveText('مسير'), false);
  assert.equal(isPayrollSensitiveText('مسير الموظف الجديد'), false);
});

test('camelCase and possessive payroll identifiers are still refused', () => {
  // Token matching would otherwise read `salaryReport` as one unknown word. Callback
  // and capability ids in this codebase use camelCase as often as snake_case.
  for (const attempt of ['salaryReport', 'netPay', 'basePayroll', "salary's", 'grossSalaryTotal']) {
    assert.ok(isPayrollSensitiveText(attempt), `${attempt} must be refused`);
  }
});

test('embedded payroll terms in callback and command syntax are still refused', () => {
  // The case the old substring rule existed for. Separators already become token
  // breaks, so nothing is lost by matching on tokens.
  for (const attempt of [
    'req:approve:salary:123',
    '/salary_report@wasla_bot',
    'finance/payroll/list',
    'x:salary_amount:1',
    'menu.salary.view',
    // Bot-addressed commands. This is how a payroll request actually reaches a
    // group, and the form that regressed while this fix was being written: without
    // `@` as a separator it tokenizes as `salary@wasla` and matches nothing.
    '/salary@wasla_ops_bot',
    '/payroll@wasla_ops_bot',
    '/base_salary@wasla_ops_bot',
  ]) {
    assert.ok(isPayrollSensitiveText(attempt), `${attempt} must be refused`);
  }
});

// ── The rider bot is not affected ────────────────────────────────────────────

test('the rider bot may still submit its own IBAN update', () => {
  // The deny screen is about the group, not the word. Applying it to the rider bot
  // would break an existing, wanted feature.
  assert.doesNotThrow(() => assertOperationsRequestAllowed('rider', {
    commandText: '/iban SA1234567890123456789012',
  }));
  assert.doesNotThrow(() => assertOperationsRequestAllowed('rider', { commandText: 'تحديث الآيبان' }));
});

test('the executive bot is not screened by the group deny policy', () => {
  assert.doesNotThrow(() => assertOperationsRequestAllowed('executive', { commandText: '/salary' }));
});

// ── Capabilities ─────────────────────────────────────────────────────────────

test('payroll capability families are denied to the operations role', () => {
  const denied = [
    'finance.salary', 'finance.salary.view', 'finance.payroll.run',
    'finance.deduction.personal.list', 'employee.salary.read',
    'payroll', 'payroll.export', 'salary', 'salary.slip',
  ];
  for (const capability of denied) {
    assert.equal(isDeniedCapability('operations', capability), true, capability);
    assert.throws(
      () => assertCapabilityAllowed('operations', capability),
      (error) => error instanceof TelegramDeniedError && error.reason === 'payroll_denied',
    );
  }
});

test('the deny list matches on capability boundaries, not shared spelling', () => {
  assert.equal(isDeniedCapability('operations', 'finance.salaryless'), false);
  assert.equal(isDeniedCapability('operations', 'operations.riders'), false);
  assert.equal(isDeniedCapability('operations', 'salaryband'), false);
});

test('no permission can lift the operations payroll deny', () => {
  // There is no argument, flag or actor that assertCapabilityAllowed consults —
  // the refusal is unconditional for the role by construction.
  assert.equal(assertCapabilityAllowed.length, 2);
  assert.throws(() => assertCapabilityAllowed('operations', 'finance.salary'), TelegramDeniedError);
});

test('rider and executive roles are not blanket-denied payroll capabilities', () => {
  // Their containment is scope and configured domains respectively, enforced in
  // authorization.js. Encoding it here would misrepresent where the boundary is.
  assert.equal(isDeniedCapability('rider', 'finance.salary'), false);
  assert.equal(isDeniedCapability('executive', 'finance.salary'), false);
});

// ── Outbound payload ─────────────────────────────────────────────────────────

test('a response row carrying a payroll column is refused for the operations group', () => {
  for (const column of PAYROLL_EMPLOYEE_COLUMNS) {
    assert.throws(
      () => assertNoPayrollFields('operations', { id: 'e1', name: 'أحمد', [column]: 'value' }),
      (error) => error instanceof TelegramDeniedError && error.reason === 'payroll_column_denied',
      `${column} must not be sendable to the operations group`,
    );
  }
});

test('a list of rows is screened, not only the first', () => {
  assert.throws(
    () => assertNoPayrollFields('operations', [
      { id: 'e1', name: 'أحمد' },
      { id: 'e2', name: 'خالد', net_salary: 4_500 },
    ]),
    TelegramDeniedError,
  );
});

test('nested and deeply nested payroll fields are refused', () => {
  const payloads = [
    { employee: { base_salary: 5_000 } },
    { payroll: { details: { net_salary: 4_500 } } },
    [{ employee: { gross_salary: 6_000 } }],
    { rows: [[[{ compensation: { monthly_salary: 5_500 } }]]] },
  ];
  for (const payload of payloads) {
    assert.throws(() => assertNoPayrollFields('operations', payload), TelegramDeniedError);
  }
});

test('recursive payroll screening tolerates cyclic safe objects', () => {
  const payload = { employee: { name: 'أحمد' } };
  payload.self = payload;
  assert.equal(assertNoPayrollFields('operations', payload), payload);
});

test('nested IBAN is not misclassified as payroll', () => {
  const payload = { employee: { iban: 'SA123', bank_account_number: 'SA456' } };
  assert.equal(assertNoPayrollFields('operations', payload), payload);
});

test('a null payroll column is not a leak', () => {
  // A select that returned the column but no value has nothing to disclose;
  // throwing would block legitimate rows over a column name alone.
  assert.doesNotThrow(() => assertNoPayrollFields('operations', { id: 'e1', net_salary: null }));
  assert.doesNotThrow(() => assertNoPayrollFields('operations', { id: 'e1', base_salary: undefined }));
});

test('an operational row passes the outbound screen unchanged', () => {
  const row = { id: 'e1', name: 'أحمد', phone: '0501234567', status: 'active', city: 'الرياض' };
  assert.deepEqual(assertNoPayrollFields('operations', row), row);
});

test('the outbound screen does not apply to rider or executive payloads', () => {
  const row = { id: 'e1', iban: 'SA1234567890123456789012' };
  assert.doesNotThrow(() => assertNoPayrollFields('rider', row));
  assert.doesNotThrow(() => assertNoPayrollFields('executive', row));
});

test('non-object payloads pass through', () => {
  assert.equal(assertNoPayrollFields('operations', null), null);
  assert.equal(assertNoPayrollFields('operations', 'text'), 'text');
});

// ── Normalization ────────────────────────────────────────────────────────────

test('separators collapse so one term covers every punctuation variant', () => {
  assert.equal(normalizeDenyText('salary-report'), 'salary_report');
  assert.equal(normalizeDenyText('salary report'), 'salary_report');
  assert.equal(normalizeDenyText('salary:report'), 'salary_report');
  assert.equal(normalizeDenyText('salary.report'), 'salary_report');
});

test('Arabic normalization folds alef, ta marbuta and alef maksura', () => {
  assert.equal(normalizeDenyText('أجر'), normalizeDenyText('اجر'));
  assert.equal(normalizeDenyText('قسيمة'), normalizeDenyText('قسيمه'));
  assert.equal(normalizeDenyText('على'), normalizeDenyText('علي'));
});

test('a denied request never explains that payroll was what it asked for', () => {
  try {
    assertOperationsRequestAllowed('operations', { commandText: '/salary' });
    assert.fail('expected a refusal');
  } catch (error) {
    const message = error.message.toLowerCase();
    for (const term of ['salary', 'payroll', 'iban', 'bank']) {
      assert.ok(!message.includes(term), `refusal must not name ${term}`);
    }
  }
});

// ─── T3 security review (§16): explicit salary-slip deny coverage ────────────
//
// T3's salary-slip actions (salary_slip_upload/send_preview/send_batch/
// delivery_log) live entirely in server/lib/domains/telegram.js, reached only
// through the authenticated web-admin action dispatcher — never through this
// bot's command/callback router. There is therefore no operations command or
// callback that reaches them structurally (see telegramWebhook.test.js's
// "an operations bot update reaches the operations handler and nothing else",
// which is the router-level proof of that isolation). These tests cover the
// three deny mechanisms this module actually offers, against the exact T3
// strings a reviewer would craft.

test('T3: crafted commands/callbacks naming salary-slip actions are refused as payroll-sensitive text', () => {
  for (const candidate of [
    '/salary_slip_send_batch',
    '/salary_slip_upload',
    'salary_slip_delivery_log',
    'salary_slip_delivery_log:emp-123',
    'action:salary_slip_send_batch',
    'payroll_slips',
    'قسيمة راتب',
  ]) {
    assert.equal(
      isPayrollSensitiveText(candidate), true,
      `expected "${candidate}" to be recognised as payroll-sensitive text`,
    );
    assert.ok(deniedText(candidate), `expected a command reading "${candidate}" to be denied`);
  }
});

test('T3: IBAN text is still explicitly NOT payroll-sensitive — the deny list must not widen onto it', () => {
  for (const candidate of ['/iban', 'iban_update', 'iban:approve:req-1', 'تحديث الآيبان']) {
    assert.equal(isPayrollSensitiveText(candidate), false, `"${candidate}" must remain allowed`);
  }
});

test('T3: an exact salary_slip field is still refused outbound to operations', () => {
  assert.throws(
    () => assertNoPayrollFields('operations', { salary_slip: 'some-value' }),
    (error) => error instanceof TelegramDeniedError && error.reason === 'payroll_column_denied',
  );
});

// FIXED (was: reported, not fixed — see the accompanying review). assertNoPayrollFields
// used to match field NAMES by exact set membership only, not by the same
// prefix/token matching isDeniedCapability and isPayrollSensitiveText already use.
// The exact literal "salary_slip" was caught but its plural, a nested "_id" variant,
// and the literal T3 action name were not. assertNoPayrollFields now also runs
// isPayrollSensitiveText(key), so any key that tokenizes to a payroll term (or
// contains one as a leading whole-token sequence, e.g. "salary_slip_send_batch")
// is denied, not just the literal columns in PAYROLL_EMPLOYEE_COLUMNS.
test('T3: assertNoPayrollFields now catches salary/payroll field-name variants beyond the exact literal', () => {
  const refuses = (payload) => {
    try {
      assertNoPayrollFields('operations', payload);
      return false;
    } catch (error) {
      return error instanceof TelegramDeniedError && error.reason === 'payroll_column_denied';
    }
  };
  assert.ok(refuses({ payroll_slips: 'x' }), 'plural "payroll_slips" must now be denied');
  assert.ok(refuses({ salary_slips: 'x' }), 'plural "salary_slips" must now be denied');
  assert.ok(refuses({ nested: { salary_slip_id: 'x' } }), 'a nested "_id"-suffixed key must now be denied');
  assert.ok(refuses({ salary_slip_send_batch: 'x' }), 'the literal T3 action name must now be denied');
  assert.ok(refuses({ salary_slip_send: 'x' }), 'salary_slip_send must be denied');
  assert.ok(refuses({ salary_slip_delivery: 'x' }), 'salary_slip_delivery must be denied');
  assert.ok(refuses({ salary_slip_delivery_log: 'x' }), 'salary_slip_delivery_log must be denied');
  assert.ok(refuses({ payroll_slip: 'x' }), 'singular "payroll_slip" must be denied');
  assert.ok(refuses({ payroll_amount: 'x' }), 'payroll_amount must be denied');
  assert.ok(refuses({ rows: [{ nested: { deep: { salary_slip_send_batch: 'x' } } }] }), 'a deeply nested array/object form must be denied');
});

test('T3: the field-name hardening does not widen onto IBAN or ordinary words', () => {
  const allows = (payload) => {
    try {
      assertNoPayrollFields('operations', payload);
      return true;
    } catch {
      return false;
    }
  };
  assert.ok(allows({ iban: 'SA1234567890123456789012' }), 'iban must remain allowed');
  assert.ok(allows({ IBAN: 'SA1234567890123456789012' }), 'IBAN (any case) must remain allowed');
  assert.ok(allows({ employee_iban: 'SA1234567890123456789012' }), 'employee_iban must remain allowed');
  assert.ok(allows({ bank_account: 'SA1234567890123456789012' }), 'bank_account must remain allowed');
  assert.ok(allows({ bank_account_number: 'SA1234567890123456789012' }), 'bank_account_number must remain allowed');
  assert.ok(allows({ 'تحديث_الآيبان': 'SA1234567890123456789012' }), 'an IBAN-update-labeled field name must remain allowed');
  assert.ok(allows({ sewage: 'x' }), '"sewage" must remain allowed as a field name');
  assert.ok(allows({ 'تاجر': 'x' }), '"تاجر" must remain allowed as a field name');
  assert.ok(allows({ 'مهاجر': 'x' }), '"مهاجر" must remain allowed as a field name');
  assert.ok(allows({ nested: { 'مسيرة_الموظف': 'x' } }), '"مسيرة الموظف" must remain allowed nested');
});

test('T3: isDeniedCapability does not recognise underscore-separated T3 action names — a hierarchy-prefix-only limitation, documented not fixed', () => {
  // isDeniedCapability is never actually called with these strings in production
  // (salary-slip actions do not pass through this capability system at all), but
  // recording its real behavior here means a future capability-id scheme for T3
  // gets this fact for free instead of rediscovering it.
  assert.equal(isDeniedCapability('operations', 'salary_slip_send_batch'), false);
  assert.equal(isDeniedCapability('operations', 'salary.slip_send_batch'), true);
  // IBAN must remain unaffected either way.
  assert.equal(isDeniedCapability('operations', 'iban'), false);
  assert.equal(isDeniedCapability('operations', 'iban_update'), false);
});
