import { describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { LETTER_TEMPLATES } from './letterTemplates';

/**
 * Template titles and field labels are looked up through `t(def.titleKey)`, which the
 * `referencedKeys` scan cannot see. Without this, a missing key renders as raw text.
 */
describe('letter template i18n keys', () => {
  const keys = Object.values(LETTER_TEMPLATES).flatMap((def) => [
    def.titleKey,
    def.descriptionKey,
    ...def.fields.flatMap((field) => [
      field.labelKey,
      ...(field.options?.map((option) => option.labelKey) ?? []),
    ]),
  ]);

  it.each(keys)('%s resolves in Arabic and English', (key) => {
    expect(i18n.getResource('ar', 'translation', key)).toEqual(expect.any(String));
    expect(i18n.getResource('en', 'translation', key)).toEqual(expect.any(String));
  });
});
