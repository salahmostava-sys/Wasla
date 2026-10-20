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
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@app/i18n';
import { LITERAL_EN } from '@app/i18n/literalCatalog';

export type LiteralVars = Record<string, string | number | bigint | null | undefined>;
export type Tl = (arabic: string, vars?: LiteralVars) => string;

export function translateLiteral(language: string | undefined, arabic: string, vars?: LiteralVars): string {
  const template = language?.startsWith('en') ? (LITERAL_EN[arabic] ?? arabic) : arabic;
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name] ?? '') : match,
  );
}

export const tl: Tl = (arabic, vars) => translateLiteral(i18n.language, arabic, vars);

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
  return useCallback<Tl>((arabic, vars) => translateLiteral(language, arabic, vars), [language]);
}
