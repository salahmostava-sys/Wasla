import { describe, expect, it } from 'vitest';

import { withPendingRequestCount } from './telegramRequestStats';

describe('withPendingRequestCount', () => {
  it('replaces a stale dashboard count with the requests page result', () => {
    const stats = {
      bot_enabled: true,
      bot_configured: true,
      admin_group_configured: true,
      total_active_employees: 20,
      linked_telegram_employees: 12,
      pending_rider_requests: 1,
      monthly_notifications_sent: 4,
    };

    const updatedStats = withPendingRequestCount(stats, 0);

    expect(updatedStats).not.toBeNull();
    expect(updatedStats?.pending_rider_requests).toBe(0);
  });

  it('keeps null stats null until dashboard statistics load', () => {
    expect(withPendingRequestCount(null, 0)).toBeNull();
  });
});
