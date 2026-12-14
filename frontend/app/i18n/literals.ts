/**
 * English for UI copy that is written inline in Arabic.
 *
 * Most screens were built Arabic-first with the copy typed straight into the
 * component. Rather than inventing a key for each of those ~1,500 strings, the
 * Arabic text itself is the key: `tl('حفظ')` renders «حفظ» in Arabic and the
 * catalog's English in English. Interpolation uses `{{name}}` like i18next.
 *
 * - Components and hooks take a language-bound `tl` from `useTl()`, so they
 *   re-render (and memoised values recompute) when the language changes.
 * - Plain helpers import `tl` directly; it reads the current language on call.
 *
 * A string missing from the catalog falls back to the Arabic, never to a key.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@app/i18n';
import { fixArabicCounts } from '@app/i18n/arabicCounts';

export type LiteralVars = Record<string, string | number | bigint | null | undefined>;
export type Tl = (arabic: string, vars?: LiteralVars) => string;

let englishCatalog: Record<string, string> | null = null;
let englishCatalogPromise: Promise<Record<string, string>> | null = null;
let lastCatalogFailureAt = Number.NEGATIVE_INFINITY;
const CATALOG_RETRY_COOLDOWN_MS = 5000;
const catalogListeners = new Set<() => void>();

function subscribeCatalog(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

function getCatalogSnapshot(): Record<string, string> | null {
  return englishCatalog;
}

/**
 * Lazy-loads the ~130 KB Arabic->English literal catalog only when English is
 * active, keeping it out of the initial Arabic JS entry bundle.
 */
export function ensureEnglishLiteralCatalog(): Promise<Record<string, string>> {
  if (englishCatalog) return Promise.resolve(englishCatalog);
  if (!englishCatalogPromise) {
    englishCatalogPromise = import('@app/i18n/literalCatalog').then(
      (mod) => {
        englishCatalog = mod.LITERAL_EN;
        for (const listener of catalogListeners) listener();
        return englishCatalog;
      },
      (error: unknown) => {
        // A cached rejection would make every later attempt fail without retrying.
        englishCatalogPromise = null;
        lastCatalogFailureAt = Date.now();
        throw error;
      },
    );
  }
  return englishCatalogPromise;
}

/**
 * Fire-and-forget load. Failures are swallowed (strings keep their Arabic
 * fallback) and retried: always on an explicit language switch, otherwise at
 * most once per cooldown so a render loop cannot hammer a failing chunk.
 */
export function requestEnglishLiteralCatalog(force = false): void {
  if (englishCatalog) return;
  if (!force && Date.now() - lastCatalogFailureAt < CATALOG_RETRY_COOLDOWN_MS) return;
  ensureEnglishLiteralCatalog().catch(() => {
    // The loader sets the retry cooldown. Keep displaying the Arabic fallback until then.
  });
}

if (i18n.language?.startsWith('en')) {
  requestEnglishLiteralCatalog(true);
}

i18n.on('languageChanged', (lng: string) => {
  if (lng?.startsWith('en')) {
    requestEnglishLiteralCatalog(true);
  }
});

function englishTemplate(catalog: Record<string, string> | null, arabic: string) {
  if (!catalog) requestEnglishLiteralCatalog();
  return catalog?.[arabic] ?? arabic;
}

function interpolateLiteral(template: string, vars: LiteralVars) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name] ?? '') : match,
  );
}

export function translateLiteral(
  language: string | undefined,
  arabic: string,
  vars?: LiteralVars,
  catalog: Record<string, string> | null = englishCatalog,
): string {
  const english = Boolean(language?.startsWith('en'));
  const template = english ? englishTemplate(catalog, arabic) : arabic;
  if (!vars) return template;
  const filled = interpolateLiteral(template, vars);
  return english ? filled : fixArabicCounts(filled);
}

let languageOverride: string | null = null;

export const tl: Tl = (arabic, vars) => translateLiteral(languageOverride ?? i18n.language, arabic, vars);

/**
 * Runs `build` with every plain `tl()` inside it answering in `language`. For memoised
 * values built by helpers that use the plain `tl` (the insights engine, say): passing
 * the current language makes it a real dependency of the memo, so a language switch
 * rebuilds the text instead of leaving it in the previous language.
 */
export function withLiteralLanguage<T>(language: string, build: () => T): T {
  const previous = languageOverride;
  languageOverride = language;
  try {
    return build();
  } finally {
    languageOverride = previous;
  }
}

/**
 * Marks Arabic text that is created once, before any language is known — zod
 * messages built at module load — and translated where it is displayed:
 * `tl(error.message)`. It returns the text unchanged; it exists so the catalog test
 * can find these strings.
 */
export const tlKey = (arabic: string): string => arabic;

export function useTl(): Tl {
  const { i18n: instance } = useTranslation();
  const language = instance.language;
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot);
  return useCallback<Tl>((arabic, vars) => translateLiteral(language, arabic, vars, catalog), [language, catalog]);
}
