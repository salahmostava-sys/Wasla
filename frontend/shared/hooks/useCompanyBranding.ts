import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { settingsHubService } from '@services/settingsHubService';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { tradeRegisterToBranding, type CompanyBranding } from '@shared/lib/documentBranding';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

/**
 * Loads the client company's branding (name, unified/700 number, CR, VAT,
 * address) for printed-document headers/footers. Shares the React Query cache
 * with the Organization Info settings tab (same key).
 */
export function useCompanyBranding(): { branding: CompanyBranding; loading: boolean } {
  const { enabled } = useAuthQueryGate();
  const { data: brandingData, isLoading: isBrandingLoading } = useQuery({
    queryKey: settingsQueryKeys.companyBranding,
    queryFn: () => settingsHubService.getCompanyBranding(),
    enabled,
    staleTime: 5 * 60_000,
  });
  const { data: systemSettings, isLoading: isSettingsLoading } = useQuery({
    queryKey: settingsQueryKeys.systemSettings,
    queryFn: () => settingsHubService.getSystemSettings(),
    enabled,
    staleTime: 5 * 60_000,
  });

  // Memoize so the branding object identity is stable across renders (safe to
  // put in effect dependency arrays).
  const branding = useMemo(() => {
    const projectNameAr = systemSettings?.project_name_ar?.trim() || '';
    const projectNameEn = systemSettings?.project_name_en?.trim() || projectNameAr;

    return tradeRegisterToBranding({
      ...brandingData,
      // The app header stores the company identity in system settings. Use it
      // when the trade register has not been configured yet, rather than
      // showing the product name on printed financial documents.
      name: brandingData?.name?.trim() || projectNameAr || null,
      name_en: brandingData?.name_en?.trim() || projectNameEn || null,
    }, systemSettings?.logo_url);
  }, [brandingData, systemSettings?.logo_url, systemSettings?.project_name_ar, systemSettings?.project_name_en]);
  return { branding, loading: isBrandingLoading || isSettingsLoading };
}
