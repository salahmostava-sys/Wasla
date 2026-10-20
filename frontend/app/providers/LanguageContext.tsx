import { createContext, useCallback, useContext, useEffect, ReactNode, useMemo, useState } from 'react';
import i18n from '@app/i18n';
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
    // Switch i18next before the state update, so the render it triggers already
    // reads the new language — plain helpers that call `tl()` read it directly.
    void i18n.changeLanguage(nextLanguage);
    setLanguage(nextLanguage);
    persistLanguage(nextLanguage);
  }, []);

  useEffect(() => {
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
    // Both languages get the same stack. Tajawal covers Latin as well as Arabic, so
    // switching to English is a change of content, not of typeface — the previous
    // LTR stack led with Inter, which is loaded subsetted to digits only (see
    // app/styles/index.css), and so resolved English prose to a system font.
    document.documentElement.style.fontFamily =
      "'Inter', 'Tajawal', 'IBM Plex Sans Arabic', system-ui, -apple-system, sans-serif";
    void i18n.changeLanguage(language);
  }, [language, isRTL]);

  const value = useMemo<LanguageContextType>(
    () => ({ lang: language, isRTL, setLang }),
    [language, isRTL, setLang],
  );

  // No direction provider here: the UI layer is HeroUI, and HeroUIProvider —
  // mounted just inside this one (see App.tsx) — derives direction from the
  // locale it is given, which is driven by `isRTL` above. The `dir` attribute
  // written onto <html> in the effect is what CSS and non-HeroUI markup read.
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => useContext(LanguageContext);
