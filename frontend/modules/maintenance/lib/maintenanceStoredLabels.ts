import { tlKey } from '@app/i18n/literals';

/**
 * Maintenance types, statuses and part units are stored in Arabic; these markers
 * register them with the literal catalog so `tl(value)` can show them in English.
 */
export const MAINTENANCE_STORED_LABELS = [
  tlKey('غيار زيت'), tlKey('صيانة دورية'), tlKey('إطارات'), tlKey('بطارية'),
  tlKey('فرامل'), tlKey('أعطال'), tlKey('أخرى'), tlKey('قطعة'),
] as const;
