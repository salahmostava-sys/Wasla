import { tlKey } from '@app/i18n/literals';

/**
 * Maintenance types, statuses and part units are stored in Arabic; these markers
 * register them with the literal catalog so `tl(value)` can show them in English.
 *
 * Nothing imports this file on purpose: the `tlKey` calls are what the literal catalog
 * scan reads, and `literals.test.ts` relies on them. Deleting it would silently drop the
 * English text for these stored values, so keep it unless they are stored as keys instead.
 */
export const MAINTENANCE_STORED_LABELS = [
  tlKey('غيار زيت'), tlKey('صيانة دورية'), tlKey('إطارات'), tlKey('بطارية'),
  tlKey('فرامل'), tlKey('أعطال'), tlKey('أخرى'), tlKey('قطعة'),
] as const;
