import assert from 'node:assert/strict';
import test from 'node:test';

import { formatDate, formatNumber } from './common.js';
import { formatOrderReply } from './orders.js';

const ROW = { daily_orders: 1234, month_total: 56789, target_orders: 100000 };

test('order replies show thousands separators and day-month-year dates', () => {
  const day = formatOrderReply({ kind: 'day' }, ROW, '2026-08-15', 'en');
  assert.match(day, /15-08-2026/u);
  assert.match(day, /1,234/u);
  assert.match(day, /56,789/u);
});

test('target reply shows the target and the remaining orders with separators', () => {
  const target = formatOrderReply({ kind: 'target' }, ROW, '2026-08-15', 'en');
  assert.match(target, /100,000/u);
  assert.match(target, /43,211/u);
});

test('the shared formatters keep the integer and date shapes the orders reply used', () => {
  assert.equal(formatNumber(1234567), '1,234,567');
  assert.equal(formatNumber(null), '0');
  assert.equal(formatNumber(1234.5, 2), '1,234.50');
  assert.equal(formatDate('2026-08-15'), '15-08-2026');
});
