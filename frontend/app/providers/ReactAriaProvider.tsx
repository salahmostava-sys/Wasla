import { useCallback, type ReactNode } from 'react';
import { I18nProvider, RouterProvider as AriaRouterProvider } from 'react-aria-components';
import { useHref, useNavigate } from 'react-router-dom';
import { useLanguage } from './LanguageContext';

/**
 * Wires React Aria Components' locale and link-navigation layer into the app's
 * existing router and language state. It is the sole UI-layer provider.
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
 * browser's ICU build happens to default `ar` to.
 */
const ARABIC_LOCALE = 'ar-u-ca-gregory-nu-latn';
const ENGLISH_LOCALE = 'en-US';

export function AppLocaleProvider({ isRTL, children }: { isRTL: boolean; children: ReactNode }) {
  return <I18nProvider locale={isRTL ? ARABIC_LOCALE : ENGLISH_LOCALE}>{children}</I18nProvider>;
}

export const ReactAriaRootProvider = ({ children }: { children: ReactNode }) => {
  const { isRTL } = useLanguage();
  const routerNavigate = useNavigate();

  // React Aria Components hands RouterProvider its own RouterOptions, which
  // react-router does not accept. Nothing in this app relies on them, so the
  // adapter forwards the path only.
  const navigate = useCallback((path: string) => {
    void routerNavigate(path);
  }, [routerNavigate]);

  return (
    <AppLocaleProvider isRTL={isRTL}>
      <AriaRouterProvider navigate={navigate} useHref={useHref}>
        {children}
      </AriaRouterProvider>
    </AppLocaleProvider>
  );
};
