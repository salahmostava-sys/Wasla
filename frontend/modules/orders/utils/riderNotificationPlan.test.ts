import { describe, expect, it } from 'vitest';

import { telegramRecipients } from './riderNotificationPlan';
import type { Employee } from '@modules/orders/types';

const employee = (id: string, extra: Partial<Employee> = {}): Employee => ({
  id,
  name: id,
  telegram_chat_id: 123,
  telegram_notifications_enabled: true,
  ...extra,
});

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

  it('returns nothing when no rider is linked', () => {
    const result = telegramRecipients([
      employee('emp-1', { telegram_chat_id: null }),
      employee('emp-2', { telegram_chat_id: undefined }),
    ]);

    expect(result).toEqual([]);
  });
});
