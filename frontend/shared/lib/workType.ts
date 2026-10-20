import type { WorkType } from '@shared/types/shifts';
import { tl } from '@app/i18n/literals';

type WorkTypeCarrier = {
  work_type?: WorkType | null;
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

export function getWorkTypeLabel(workType?: WorkType | null): string {
  if (workType === 'shift') return tl('دوام');
  if (workType === 'hybrid') return tl('مختلط');
  return tl('طلبات');
}
