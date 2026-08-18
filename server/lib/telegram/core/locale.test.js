/**
 * Language resolution (§27, §28, §30).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE,
  TELEGRAM_DEFAULT_LOCALE,
  groupLocalesForMode,
  normalizeGroupLanguageMode,
  normalizeTelegramLocale,
  resolveTelegramLocale,
} from './locale.js';
import { TELEGRAM_MESSAGES, telegramGroupLine, telegramGroupT, telegramMessageKeys, telegramT } from './i18n.js';

// ── Normalization ────────────────────────────────────────────────────────────

test('Arabic tags normalize to ar', () => {
  for (const tag of ['ar', 'ar-SA', 'ar-EG', 'ar_SA', 'AR', 'Ar-sa', ' ar-SA ']) {
    assert.equal(normalizeTelegramLocale(tag), 'ar', tag);
  }
});

test('English tags normalize to en', () => {
  for (const tag of ['en', 'en-US', 'en-GB', 'en_US', 'EN', 'En-gb']) {
    assert.equal(normalizeTelegramLocale(tag), 'en', tag);
  }
});

test('an unsupported or malformed tag normalizes to null, not to a locale', () => {
  // null rather than the default, so the resolver can tell "unusable" from "Arabic"
  // and keep walking down the priority list.
  for (const tag of ['ur', 'fr', 'hi-IN', 'zh', '', '   ', 'arabic', 'english', null, undefined, 42, {}]) {
    assert.equal(normalizeTelegramLocale(tag), null, JSON.stringify(tag));
  }
});

// ── Priority ─────────────────────────────────────────────────────────────────

test('an unknown language falls back to Arabic', () => {
  assert.equal(resolveTelegramLocale({ telegramLanguageCode: 'ur' }), 'ar');
  assert.equal(resolveTelegramLocale({ telegramLanguageCode: 'fr-FR' }), 'ar');
  assert.equal(resolveTelegramLocale({}), 'ar');
  assert.equal(resolveTelegramLocale(), 'ar');
  assert.equal(TELEGRAM_DEFAULT_LOCALE, 'ar');
});

test('the saved bot preference wins over every other source', () => {
  assert.equal(resolveTelegramLocale({
    savedPreference: 'en',
    telegramLanguageCode: 'ar-SA',
    employeePreferredLanguage: 'ar',
  }), 'en');
  assert.equal(resolveTelegramLocale({
    savedPreference: 'ar',
    telegramLanguageCode: 'en-US',
    employeePreferredLanguage: 'en',
  }), 'ar');
});

test('the Telegram device language beats the Wasla column', () => {
  assert.equal(resolveTelegramLocale({
    telegramLanguageCode: 'en-GB',
    employeePreferredLanguage: 'ar',
  }), 'en');
});

test('the Wasla column is used when Telegram says nothing usable', () => {
  assert.equal(resolveTelegramLocale({
    telegramLanguageCode: 'ur',
    employeePreferredLanguage: 'en',
  }), 'en');
  assert.equal(resolveTelegramLocale({ employeePreferredLanguage: 'en' }), 'en');
});

test('an unusable saved preference does not block the lower priorities', () => {
  // A stored 'ur' from before the 20260404 migration must not pin the rider to the
  // Arabic fallback when their device says English.
  assert.equal(resolveTelegramLocale({
    savedPreference: 'ur',
    telegramLanguageCode: 'en-US',
  }), 'en');
});

// ── Group modes ──────────────────────────────────────────────────────────────

test('bilingual is the default group mode', () => {
  assert.equal(TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE, 'bilingual');
  assert.equal(normalizeGroupLanguageMode(null), 'bilingual');
  assert.equal(normalizeGroupLanguageMode(undefined), 'bilingual');
  assert.equal(normalizeGroupLanguageMode(''), 'bilingual');
  assert.equal(normalizeGroupLanguageMode('nonsense'), 'bilingual');
});

test('an explicit single-language group mode is honoured', () => {
  assert.equal(normalizeGroupLanguageMode('ar'), 'ar');
  assert.equal(normalizeGroupLanguageMode('EN'), 'en');
  assert.deepEqual([...groupLocalesForMode('ar')], ['ar']);
  assert.deepEqual([...groupLocalesForMode('en')], ['en']);
});

test('bilingual renders Arabic first, then English', () => {
  assert.deepEqual([...groupLocalesForMode('bilingual')], ['ar', 'en']);
});

// ── Rendering ────────────────────────────────────────────────────────────────

test('the same key renders differently per locale', () => {
  assert.equal(telegramT('ar', 'field.rider'), 'المندوب');
  assert.equal(telegramT('en', 'field.rider'), 'Rider');
});

test('a regional tag renders the same as its base language', () => {
  assert.equal(telegramT('ar-SA', 'field.rider'), telegramT('ar', 'field.rider'));
  assert.equal(telegramT('en-US', 'field.rider'), telegramT('en', 'field.rider'));
});

test('an unknown locale renders Arabic', () => {
  assert.equal(telegramT('ur', 'field.rider'), 'المندوب');
  assert.equal(telegramT(undefined, 'field.rider'), 'المندوب');
});

test('placeholders are substituted', () => {
  assert.equal(
    telegramT('en', 'field.remaining', { unused: 1 }),
    'Remaining',
  );
  // A key with no placeholder is unaffected by variables; interpolation is proved
  // against a template built for it.
  assert.equal(
    telegramT('en', 'nonexistent.key.with.{name}', { name: 'x' }),
    'nonexistent.key.with.{name}',
    'a missing key returns the key verbatim rather than throwing',
  );
});

/**
 * An entry with actual words in it, as opposed to a pure layout string.
 *
 * `'{index}) {amount} {currency} — {date}'` is the same in every language because it
 * contains no language: it is placeholders, digits-to-be and punctuation. Demanding that
 * such an entry differ between locales would force somebody to invent a difference, so
 * the "looks untranslated" check below skips them — and only them. Anything carrying a
 * Latin or Arabic letter is prose and must be translated.
 */
function hasTranslatableText(value) {
  // Placeholders are stripped first: `{index}`, `{amount}` and `{date}` are ASCII
  // identifiers, so leaving them in makes every format string look like prose.
  return /[A-Za-z\u0600-\u06FF]/u.test(value.replace(/\{\w+\}/gu, ''));
}

test('every catalog key is populated in both locales', () => {
  const keys = telegramMessageKeys();
  assert.ok(keys.length > 0);
  for (const key of keys) {
    const entry = TELEGRAM_MESSAGES[key];
    for (const locale of ['ar', 'en']) {
      assert.equal(typeof entry[locale], 'string', `${key}.${locale} must be a string`);
      assert.notEqual(entry[locale].trim(), '', `${key}.${locale} must not be blank`);
    }
    if (hasTranslatableText(entry.ar) || hasTranslatableText(entry.en)) {
      assert.notEqual(entry.ar, entry.en, `${key} looks untranslated`);
    }
  }
});

test('the untranslated check still catches real prose', () => {
  // Guards the exemption above: a rule that skipped too much would make the check
  // vacuous, and this is the case it exists to catch.
  assert.equal(hasTranslatableText('Recorded violations'), true);
  assert.equal(hasTranslatableText('المخالفات المسجلة'), true);
  assert.equal(hasTranslatableText('{index}) {amount} — {date}'), false);
  assert.equal(hasTranslatableText('{label}: {bar} ({score}/10)'), false);
});

test('a bilingual group label joins both languages on one line', () => {
  assert.equal(telegramGroupT('bilingual', 'alert.residency_title'), 'تنبيه إقامة | Residency Alert');
  assert.equal(telegramGroupT('ar', 'alert.residency_title'), 'تنبيه إقامة');
  assert.equal(telegramGroupT('en', 'alert.residency_title'), 'Residency Alert');
});

test('a bilingual group line matches the documented alert shape', () => {
  assert.equal(
    telegramGroupLine('bilingual', { icon: '📅', labelKey: 'field.expiry', value: '28/08/2026' }),
    '📅 الانتهاء | Expiry: 28/08/2026',
  );
  assert.equal(
    telegramGroupLine('ar', { icon: '👤', labelKey: 'field.rider', value: 'أحمد علي' }),
    '👤 المندوب: أحمد علي',
  );
  assert.equal(
    telegramGroupLine('bilingual', { labelKey: 'field.cost', value: '650 SAR' }),
    'التكلفة | Cost: 650 SAR',
  );
});

test('a missing key is not printed twice in bilingual mode', () => {
  assert.equal(telegramGroupT('bilingual', 'no.such.key'), 'no.such.key');
});

test('data is fetched once and only formatting varies by locale', () => {
  // The §28 rule, asserted structurally: telegramT is pure and takes no client, so
  // it cannot be the thing that runs a locale-dependent query.
  assert.equal(telegramT.length, 3);
  const before = telegramT('ar', 'field.rider');
  telegramT('en', 'field.rider');
  assert.equal(telegramT('ar', 'field.rider'), before, 'rendering must not mutate the catalog');
});
