import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTelegramDeliveryRow,
  isTelegramDeliveryRetrySafe,
  sanitizeTelegramPreview,
} from './delivery.js';

test('salary-slip previews retain only the document label and period', () => {
  const preview = sanitizeTelegramPreview({
    category: 'salary_slip',
    text: 'Net salary SAR 12,345.67 for Ahmed',
    documentType: 'salary_slip',
    metadata: { period: '2026-07', salary_amount: 12_345.67 },
  });

  assert.equal(preview, 'Salary slip — 2026-07');
  assert.doesNotMatch(preview, /12,?345|Ahmed/iu);
});

test('generic previews redact embedded Telegram credentials and stay bounded', () => {
  const token = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcd';
  const preview = sanitizeTelegramPreview({
    category: 'generic_notification',
    text: `Delivery failed at https://api.telegram.org/bot${token}/sendMessage ${'x'.repeat(700)}`,
  });

  assert.doesNotMatch(preview, new RegExp(token, 'u'));
  assert.match(preview, /REDACTED_BOT_TOKEN/u);
  assert.ok(preview.length <= 500);
});

test('delivery rows use safe metadata and server-owned recipient identity', () => {
  const row = buildTelegramDeliveryRow({
    botRole: 'rider',
    recipientType: 'rider',
    telegramChatId: '-100123',
    employeeId: '11111111-1111-4111-8111-111111111111',
    category: 'campaign',
    source: 'campaign',
    locale: 'ar',
    text: 'Update your profile',
    idempotencyKey: 'campaign:recipient:1',
    metadata: { bot_token: 'not-safe', campaign_title: 'Profile update' },
  });

  assert.equal(row.telegram_chat_id, '-100123');
  assert.equal(row.safe_preview_text, 'Update your profile');
  assert.equal(row.status, 'queued');
  assert.deepEqual(row.metadata, { bot_token: '[REDACTED_BOT_TOKEN]', campaign_title: 'Profile update' });
});

test('retry policy refuses state-changing and salary deliveries', () => {
  assert.equal(isTelegramDeliveryRetrySafe({ message_category: 'generic_notification', delivery_source: 'test', status: 'failed' }), true);
  assert.equal(isTelegramDeliveryRetrySafe({ message_category: 'salary_slip', delivery_source: 'salary_slip', status: 'failed' }), false);
  assert.equal(isTelegramDeliveryRetrySafe({ message_category: 'callback', delivery_source: 'interactive', status: 'failed' }), false);
  assert.equal(isTelegramDeliveryRetrySafe({ message_category: 'campaign', delivery_source: 'campaign', status: 'sent' }), false);
});
