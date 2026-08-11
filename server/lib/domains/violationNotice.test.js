import assert from 'node:assert/strict';
import test from 'node:test';

import { buildViolationNoticeMessage, violationNoticeStatus } from './telegram.js';

const rider = { id: 'emp-1', name: 'أحمد علي', telegram_chat_id: 101, status: 'active' };

const fine = (overrides = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  employee_id: rider.id,
  amount: 300,
  incident_date: '2026-07-14',
  apply_month: '2026-08',
  violation_number: 'V-101',
  violation_city: 'الرياض',
  violation_description: 'تجاوز السرعة',
  violation_plate_number: 'أ ب ج 1234',
  payroll_note: 'يخصم من راتب أغسطس',
  ...overrides,
});

test('the notice carries each fine, its recorded note and the total owed', () => {
  const { text } = buildViolationNoticeMessage(rider, [fine(), fine({ id: '2', amount: 200.5 })], '');

  assert.match(text, /أحمد علي/u);
  assert.match(text, /2 مخالفة غير مسددة/u);
  assert.match(text, /500\.50 ر\.س/u, 'the total must add every unpaid fine');
  assert.match(text, /رقم المخالفة: V-101/u);
  assert.match(text, /المدينة: الرياض/u);
  assert.match(text, /الملاحظة: يخصم من راتب أغسطس/u, 'the recorded note must reach the rider');
});

test('the operator note is appended to that send only', () => {
  const { text } = buildViolationNoticeMessage(rider, [fine()], 'سدد قبل نهاية الشهر');
  assert.match(text, /📌 ملاحظة الإدارة: سدد قبل نهاية الشهر/u);

  const withoutNote = buildViolationNoticeMessage(rider, [fine()], undefined);
  assert.doesNotMatch(withoutNote.text, /ملاحظة الإدارة/u);
});

test('every listed fine gets its own acknowledgement button', () => {
  const fines = Array.from({ length: 3 }, (_, index) => fine({ id: `fine-${index}` }));
  const { replyMarkup } = buildViolationNoticeMessage(rider, fines, '');

  assert.deepEqual(
    replyMarkup.inline_keyboard.map(([button]) => button.callback_data),
    ['violation_ack:fine-0', 'violation_ack:fine-1', 'violation_ack:fine-2'],
  );
});

test('a long list is capped but the count and total still cover everything', () => {
  const fines = Array.from({ length: 12 }, (_, index) => fine({ id: `fine-${index}`, amount: 100 }));
  const { text, replyMarkup } = buildViolationNoticeMessage(rider, fines, '');

  assert.equal(replyMarkup.inline_keyboard.length, 8, 'the keyboard is capped');
  assert.match(text, /12 مخالفة غير مسددة/u);
  assert.match(text, /1,200\.00 ر\.س/u);
  assert.match(text, /و4 مخالفة أخرى/u, 'the rider is told the list was trimmed');
  assert.ok(text.length <= 4_096, 'stays inside the Telegram message limit');
});

test('markdown characters in a name cannot break the message formatting', () => {
  const { text } = buildViolationNoticeMessage(
    { ...rider, name: 'عبد_الله *سالم*' },
    [fine({ payroll_note: 'ملاحظة_مهمة' })],
    'راجع _الإدارة_',
  );

  // The markers are dropped, not escaped — see stripTelegramMarkdown on why.
  assert.match(text, /عبدالله سالم/u);
  assert.match(text, /الملاحظة: ملاحظةمهمة/u);
  assert.match(text, /راجع الإدارة/u);
});

test('a rider is held back for exactly one reason, and only when it applies', () => {
  assert.equal(violationNoticeStatus(rider, 2), 'ready');
  assert.equal(violationNoticeStatus(rider, 0), 'no_unpaid_violations');
  assert.equal(violationNoticeStatus({ ...rider, telegram_chat_id: null }, 2), 'not_linked');
  assert.equal(
    violationNoticeStatus({ ...rider, telegram_notifications_enabled: false }, 2),
    'notifications_disabled',
  );
  assert.equal(violationNoticeStatus({ ...rider, status: 'ended' }, 2), 'inactive');
});
