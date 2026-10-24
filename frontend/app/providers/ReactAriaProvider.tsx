import { useCallback, type ReactNode } from 'react';
import { I18nProvider, RouterProvider as AriaRouterProvider } from 'react-aria-components';
import { useHref, useNavigate } from 'react-router-dom';
import { useLanguage } from './LanguageContext';

/**
 * Wires React Aria Components' locale and link-navigation layer into the app's
 * existing router and language state — the React Aria Components equivalent of
 * `HeroUiProvider.tsx`, which it coexists with for as long as any adapter in
 * `shared/components/ui/` still renders a HeroUI component. Once every adapter
 * has moved to React Aria Components, `HeroUiProvider.tsx` and its mount point
 * in `App.tsx` are deleted and this becomes the sole UI-layer provider.
 *
 * Mounted inside `LanguageProvider` (see App.tsx) so the locale follows the
 * language switcher rather than being fixed at boot, and inside the router so
 * `useNavigate`/`useHref` resolve.
 */

/**
 * `ar-SA` looks like the obvious choice and is the wrong one: Intl resolves it
 * to Arabic-Indic digits, so a React Aria date/number field would render
 * ٢٨/٠٧/٢٠٢٦ while the rest of the app shows 28/07/2026. The unicode extensions
 * pin Gregorian + Latin digits explicitly instead of relying on what a given
 * browser's ICU build happens to default `ar` to. Kept identical to
 * `HeroUiProvider.tsx`'s locale strings so both providers agree.
 */
const ARABIC_LOCALE = 'ar-u-ca-gregory-nu-latn';
const ENGLISH_LOCALE = 'en-US';

export const ReactAriaRootProvider = ({ children }: { children: ReactNode }) => {
  const { isRTL } = useLanguage();
  const routerNavigate = useNavigate();

  // React Aria Components hands RouterProvider its own RouterOptions, which
  // react-router does not accept. Nothing in this app relies on them, so the
  // adapter forwards the path only — same shape as HeroUiProvider's `navigate`.
  const navigate = useCallback((path: string) => {
    void routerNavigate(path);
  }, [routerNavigate]);

  return (
    <I18nProvider locale={isRTL ? ARABIC_LOCALE : ENGLISH_LOCALE}>
      <AriaRouterProvider navigate={navigate} useHref={useHref}>
        {children}
      </AriaRouterProvider>
    </I18nProvider>
  );
};
