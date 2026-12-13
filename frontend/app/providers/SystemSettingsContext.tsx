// @refresh reset
import { createContext, useContext, useEffect, ReactNode, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@app/providers/AuthContext';
import { logError } from '@shared/lib/logger';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { settingsHubService } from '@services/settingsHubService';
import { useLanguage } from '@app/providers/LanguageContext';
import { getStoredLanguage, isAppLanguage, localizedText } from '@app/i18n/language';
import { setDocumentBaseTitle } from '@shared/lib/documentTitle';

interface SystemSettings {
  id: string;
  project_name_ar: string;
  project_name_en: string;
  project_subtitle_ar: string;
  project_subtitle_en: string;
  logo_url: string | null;
  default_language: string;
  theme: string;
  iqama_alert_days?: number;
  /** لتحديث صورة الشعار في الواجهة دون كاش قديم */
  updated_at?: string | null;
}

interface SystemSettingsContextType {
  settings: SystemSettings | null;
  projectName: string;
  projectSubtitle: string;
  loading: boolean;
  refresh: () => Promise<void>;
}

// Product (software) name — fixed brand, distinct from the client company name.
// Used only as a fallback so the UI is never blank before a company is configured.
const PRODUCT_NAME_AR = 'وصلة';
const PRODUCT_NAME_EN = 'Wasla';

// project_name_* is the CLIENT COMPANY name (the delivery company that runs this
// deployment). It defaults to blank and is set by an admin from Project Settings —
// it is NOT the software's name.
const defaults: SystemSettings = {
  id: '',
  project_name_ar: '',
  project_name_en: '',
  project_subtitle_ar: 'إدارة المناديب',
  project_subtitle_en: 'Rider Management',
  logo_url: null,
  default_language: 'ar',
  theme: 'light',
  iqama_alert_days: 90,
};

const SystemSettingsContext = createContext<SystemSettingsContextType>({
  settings: defaults,
  projectName: PRODUCT_NAME_AR,
  projectSubtitle: defaults.project_subtitle_ar,
  loading: true,
  refresh: async () => {},
});

export const SystemSettingsProvider = ({ children }: { children: ReactNode }) => {
  const { user, session, authLoading } = useAuth();
  const { lang, setLang } = useLanguage();
  const enabled = !!session && !!user && !authLoading;
  const query = useQuery({
    queryKey: settingsQueryKeys.systemSettings,
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: defaults,
    queryFn: async () => {
      try {
        const data = await settingsHubService.getSystemSettings();
        return (data as SystemSettings | null) ?? defaults;
      } catch (error) {
        logError('[SystemSettingsContext] fetch settings failed', error);
        throw error;
      }
    },
  });

  const s = query.data ?? defaults;
  const loading = enabled ? query.isLoading : authLoading;
  // Show the configured company name; fall back to the product name only when the
  // company hasn't been set yet, so the shell/reports are never blank.
  const configuredName = localizedText(lang, s.project_name_ar, s.project_name_en || s.project_name_ar).trim();
  const projectName = configuredName || localizedText(lang, PRODUCT_NAME_AR, PRODUCT_NAME_EN);
  const projectSubtitle = localizedText(
    lang,
    s.project_subtitle_ar,
    s.project_subtitle_en || s.project_subtitle_ar,
  );

  useEffect(() => {
    if (!query.data || getStoredLanguage()) return;
    if (isAppLanguage(query.data.default_language)) {
      setLang(query.data.default_language);
    }
  }, [query.data, setLang]);
  // `query` is a new object every render; depending on it rebuilt this value (and
  // re-rendered every consumer) on each provider render. `refetch` is stable.
  const { refetch } = query;
  const contextValue = useMemo<SystemSettingsContextType>(
    () => ({
      settings: s,
      projectName,
      projectSubtitle,
      loading,
      refresh: async () => {
        await refetch();
      },
    }),
    [s, projectName, projectSubtitle, loading, refetch]
  );

  // Sync browser title (pages inside the app layout replace it with «project | page»).
  useEffect(() => {
    setDocumentBaseTitle(projectName);
  }, [projectName]);

  return (
    <SystemSettingsContext.Provider value={contextValue}>
      {children}
    </SystemSettingsContext.Provider>
  );
};

export const useSystemSettings = () => useContext(SystemSettingsContext);
