import { createContext, useCallback, useContext, useEffect, ReactNode, useMemo, useState } from 'react';
import i18n from '@app/i18n';
import { requestEnglishLiteralCatalog } from '@app/i18n/literals';
import {
  getInitialLanguage,
  persistLanguage,
  type AppLanguage,
} from '@app/i18n/language';

interface LanguageContextType {
  lang: AppLanguage;
  isRTL: boolean;
  setLang: (lang: AppLanguage) => void;
}

const LanguageContext = createContext<LanguageContextType>({} as LanguageContextType);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguage] = useState<AppLanguage>(getInitialLanguage);

  const isRTL = language === 'ar';
  const setLang = useCallback((nextLanguage: AppLanguage) => {
    if (nextLanguage === 'en') {
      requestEnglishLiteralCatalog(true);
    }
    // Switch i18next before the state update, so the render it triggers already
    // reads the new language — plain helpers that call `tl()` read it directly.
    void i18n.changeLanguage(nextLanguage);
    setLanguage(nextLanguage);
    persistLanguage(nextLanguage);
  }, []);

  useEffect(() => {
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
    // Both languages get the same stack. Alexandria covers Latin as well as Arabic,
    // so switching to English is a change of content, not of typeface. The family
    // itself lives in one place: --font-sans in app/styles/index.css.
    document.documentElement.style.fontFamily = 'var(--font-sans)';
    void i18n.changeLanguage(language);
  }, [language, isRTL]);

  const value = useMemo<LanguageContextType>(
    () => ({ lang: language, isRTL, setLang }),
    [language, isRTL, setLang],
  );

  // No direction provider here: the UI layer is React Aria Components, and
  // ReactAriaRootProvider — mounted just inside this one (see App.tsx) — derives
  // direction from the locale it is given, which is driven by `isRTL` above. The
  // `dir` attribute written onto <html> in the effect is what CSS and plain markup read.
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => useContext(LanguageContext);
