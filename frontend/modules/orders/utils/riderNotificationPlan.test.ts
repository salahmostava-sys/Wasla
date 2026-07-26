import { describe, expect, it } from 'vitest';

import { buildRiderSendPlan, telegramRecipients } from './riderNotificationPlan';
import type { Employee } from '@modules/orders/types';

const employee = (id: string, extra: Partial<Employee> = {}): Employee => ({
  id,
  name: id,
  telegram_chat_id: 123,
  telegram_notifications_enabled: true,
  ...extra,
});

const appIds = ['keeta', 'hunger'];
const dayNumbers = [1, 2, 3];
const employeeAppIdsByApp = { keeta: new Set(['emp-1']), hunger: new Set(['emp-2']) };
const targets = [
  { app_id: 'keeta', target_orders: 1000, employee_target_orders: 70 },
  { app_id: 'hunger', target_orders: 500, employee_target_orders: 50 },
];

describe('telegramRecipients', () => {
  it('keeps only linked riders who have not opted out', () => {
    const result = telegramRecipients([
      employee('emp-1'),
      employee('emp-2', { telegram_chat_id: null }),
      employee('emp-3', { telegram_notifications_enabled: false }),
      // null means "never set" — treated as opted in, matching the DB default
      employee('emp-4', { telegram_notifications_enabled: null }),
    ]);

    expect(result.map((e) => e.id)).toEqual(['emp-1', 'emp-4']);
  });
});

describe('buildRiderSendPlan', () => {
  it('reports the day figure for today and the total for the month', () => {
    const { sends } = buildRiderSendPlan({
      recipients: [employee('emp-1')],
      appIds,
      data: {
        'emp-1::keeta::1': 10,
        'emp-1::hunger::1': 5,
        'emp-1::keeta::2': 7,
        'emp-1::keeta::3': 3,
      },
      dayNumbers,
      today: 2,
      targets,
      employeeAppIdsByApp,
    });

    expect(sends).toEqual([
      { employeeId: 'emp-1', dailyOrders: 7, monthTotal: 25, target: 70 },
    ]);
  });

  it('silently skips riders with no orders this month', () => {
    const { sends, skippedNoTarget } = buildRiderSendPlan({
      recipients: [employee('emp-1'), employee('emp-2')],
      appIds,
      data: { 'emp-2::hunger::1': 4 },
      dayNumbers,
      today: 1,
      targets,
      employeeAppIdsByApp,
    });

    expect(sends.map((s) => s.employeeId)).toEqual(['emp-2']);
    expect(skippedNoTarget).toBe(0);
  });

  it('counts riders whose platform has no configured target instead of inventing one', () => {
    const { sends, skippedNoTarget } = buildRiderSendPlan({
      recipients: [employee('emp-1')],
      appIds,
      data: { 'emp-1::keeta::1': 10 },
      dayNumbers,
      today: 1,
      targets: [],
      employeeAppIdsByApp,
    });

    expect(sends).toEqual([]);
    expect(skippedNoTarget).toBe(1);
  });

  it('treats a zero or negative configured target as no target', () => {
    const { sends, skippedNoTarget } = buildRiderSendPlan({
      recipients: [employee('emp-1')],
      appIds,
      data: { 'emp-1::keeta::1': 10 },
      dayNumbers,
      today: 1,
      targets: [{ app_id: 'keeta', target_orders: 1000, employee_target_orders: 0 }],
      employeeAppIdsByApp,
    });

    expect(sends).toEqual([]);
    expect(skippedNoTarget).toBe(1);
  });

  it('reports zero for a day with no orders without skipping the rider', () => {
    // A rider who worked this month but not today still gets the message.
    const { sends } = buildRiderSendPlan({
      recipients: [employee('emp-1')],
      appIds,
      data: { 'emp-1::keeta::1': 10 },
      dayNumbers,
      today: 3,
      targets,
      employeeAppIdsByApp,
    });

    expect(sends).toEqual([
      { employeeId: 'emp-1', dailyOrders: 0, monthTotal: 10, target: 70 },
    ]);
  });
});
