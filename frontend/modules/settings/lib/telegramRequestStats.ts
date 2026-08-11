import type { TelegramDashboardStats } from '@services/telegramService';

export function withPendingRequestCount(
  stats: TelegramDashboardStats | null,
  pendingRequestCount: number,
): TelegramDashboardStats | null {
  if (!stats) return null;
  return { ...stats, pending_rider_requests: pendingRequestCount };
}

