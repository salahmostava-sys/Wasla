import { useCallback, type ReactNode } from 'react';
import { HeroUIProvider, type HeroUIProviderProps } from '@heroui/react';
import { useHref, useNavigate } from 'react-router-dom';
import { useLanguage } from './LanguageContext';

/**
 * Wires HeroUI's react-aria layer into the app's existing router and language
 * state. Mounted inside `LanguageProvider` (see App.tsx) so all three of these
 * hold:
 *
 *  - locale follows the language switcher rather than being fixed at boot,
 *  - `useNavigate`/`useHref` resolve, because it sits under the router,
 *  - the `dir` attribute LanguageProvider writes onto <html> agrees with the
 *    direction react-aria derives from the locale.
 *
 * Note this renders one `<div data-overlay-container>` (react-aria's
 * OverlayProvider) around the tree. Harmless here: AppLayout's root is
 * `min-h-screen` with no height:100% or flex-parent dependency, so an extra
 * block container changes no geometry.
 */

/**
 * `ar-SA` looks like the obvious choice and is the wrong one: Intl resolves it
 * to Arabic-Indic digits, so every HeroUI date field would render ٢٨/٠٧/٢٠٢٦
 * while the rest of the app shows 28/07/2026. The unicode extensions pin
 * Gregorian + Latin digits explicitly instead of relying on what a given
 * browser's ICU build happens to default `ar` to.
 */
const ARABIC_LOCALE = 'ar-u-ca-gregory-nu-latn';
const ENGLISH_LOCALE = 'en-US';

export const HeroUiRootProvider = ({ children }: { children: ReactNode }) => {
  const { isRTL } = useLanguage();
  const routerNavigate = useNavigate();

  // react-aria hands over its own RouterOptions, which react-router does not
  // accept. Nothing in this app relies on them, so the adapter forwards the
  // path only — keeping HeroUI's href-based components (Pagination,
  // Breadcrumbs) on client-side navigation instead of full page loads.
  const navigate = useCallback<NonNullable<HeroUIProviderProps['navigate']>>(
    (path) => {
      void routerNavigate(path);
    },
    [routerNavigate],
  );

  return (
    <HeroUIProvider
      locale={isRTL ? ARABIC_LOCALE : ENGLISH_LOCALE}
      navigate={navigate}
      useHref={useHref}
      // HeroUI defaults to "never", which overrides the OS setting. index.css
      // already collapses animations under prefers-reduced-motion, so framer
      // motion has to respect it too or HeroUI becomes the one component family
      // that keeps moving.
      reducedMotion="user"
    >
      {children}
    </HeroUIProvider>
  );
};
