import type { WorkType } from '@shared/types/shifts';
import { tl } from '@app/i18n/literals';

type WorkTypeCarrier = {
  work_type?: WorkType | null;
};

/** work_type is a plain string where rows come straight from the generated DB types. */
type HoursCarrier = {
  work_type?: string | null;
  track_hours?: boolean | null;
};

export function isOrderCapableWorkType(workType?: WorkType | null): boolean {
  return workType !== 'shift';
}

export function isShiftCapableWorkType(workType?: WorkType | null): boolean {
  return workType === 'shift' || workType === 'hybrid';
}

export function isOrderCapableApp<T extends WorkTypeCarrier>(app: T): boolean {
  return isOrderCapableWorkType(app.work_type);
}

export function isShiftCapableApp<T extends WorkTypeCarrier>(app: T): boolean {
  return isShiftCapableWorkType(app.work_type);
}

/** The work type as offered in the UI: 'shift_hours' saves as 'shift' with track_hours on. */
export type WorkTypeChoice = WorkType | 'shift_hours';

export function getWorkTypeChoice(app: WorkTypeCarrier & HoursCarrier): WorkTypeChoice {
  if (isHoursTrackedApp(app)) return 'shift_hours';
  return app.work_type ?? 'orders';
}

/** «دوام بالساعات · 260 س» when the target is known. */
export function getHoursWorkTypeLabel(monthlyHoursTarget?: number | null): string {
  return monthlyHoursTarget
    ? tl('دوام بالساعات · {{hours}} س', { hours: monthlyHoursTarget })
    : tl('دوام بالساعات');
}

/** A shift app that records worked hours against a monthly target. */
export function isHoursTrackedApp(app: HoursCarrier): boolean {
  return app.work_type === 'shift' && app.track_hours === true;
}

export function getWorkTypeLabel(workType?: WorkType | null, trackHours = false): string {
  if (workType === 'shift' && trackHours) return tl('دوام بالساعات');
  if (workType === 'shift') return tl('دوام');
  if (workType === 'hybrid') return tl('مختلط');
  return tl('طلبات');
}
