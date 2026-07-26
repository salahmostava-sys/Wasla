import type { DailyData, Employee } from '@modules/orders/types';
import { resolveEmployeeTarget, type DailyAppReportTarget } from '@modules/orders/utils/dailyAppReportModel';

export type RiderSend = {
  employeeId: string;
  dailyOrders: number;
  monthTotal: number;
  target: number;
};

export type RiderSendPlan = {
  sends: RiderSend[];
  /** Riders held back because their platform has no target configured this month. */
  skippedNoTarget: number;
};

type BuildRiderSendPlanParams = {
  recipients: Employee[];
  appIds: string[];
  data: DailyData;
  dayNumbers: number[];
  /** Day of month the figures describe. */
  today: number;
  targets: DailyAppReportTarget[];
  employeeAppIdsByApp: Record<string, ReadonlySet<string>>;
};

const sumForDay = (data: DailyData, employeeId: string, appIds: string[], day: number) =>
  appIds.reduce((sum, appId) => sum + (data[`${employeeId}::${appId}::${day}`] ?? 0), 0);

/**
 * Decides which riders get today's message and with what figures.
 *
 * Kept out of the hook so the rules are testable on their own: riders with no
 * orders this month are silently skipped (same as the grid), and riders whose
 * platform has no configured target are counted as skipped rather than sent an
 * invented target — the message is mostly about target progress.
 */
export function buildRiderSendPlan({
  recipients,
  appIds,
  data,
  dayNumbers,
  today,
  targets,
  employeeAppIdsByApp,
}: BuildRiderSendPlanParams): RiderSendPlan {
  const sends: RiderSend[] = [];
  let skippedNoTarget = 0;

  for (const employee of recipients) {
    const monthTotal = dayNumbers.reduce(
      (sum, day) => sum + sumForDay(data, employee.id, appIds, day),
      0,
    );
    if (monthTotal === 0) continue;

    const target = resolveEmployeeTarget({
      employeeId: employee.id,
      appIds,
      data,
      dayNumbers,
      targets,
      employeeAppIdsByApp,
    });
    if (target === null || target <= 0) {
      skippedNoTarget++;
      continue;
    }

    sends.push({
      employeeId: employee.id,
      dailyOrders: sumForDay(data, employee.id, appIds, today),
      monthTotal,
      target,
    });
  }

  return { sends, skippedNoTarget };
}

/** Riders reachable on Telegram right now: linked, and not individually opted out. */
export const telegramRecipients = (employees: Employee[]) =>
  employees.filter((e) => e.telegram_chat_id && e.telegram_notifications_enabled !== false);
