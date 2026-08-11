import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { settingsHubService } from '@services/settingsHubService';
import { useCompanyBranding } from './useCompanyBranding';

vi.mock('@services/settingsHubService', () => ({
  settingsHubService: {
    getCompanyBranding: vi.fn(),
    getSystemSettings: vi.fn(),
  },
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user-123' }, session: { access_token: 'tok' } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'test-user-123', authReady: true }),
  authQueryUserId: (id: string) => id,
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useCompanyBranding hook', () => {
  it('loads company branding from settings service and transforms trade register info', async () => {
    const mockBrandingData = {
      name: 'شركة المهمات السريعة للتوصيل',
      cr_number: '1010123456',
      tax_number: '300012345600003',
    };
    vi.mocked(settingsHubService.getCompanyBranding).mockResolvedValue(mockBrandingData as never);

    const { result } = renderHook(() => useCompanyBranding(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.branding).toBeDefined();
    expect(result.current.branding.nameAr).toBe('شركة المهمات السريعة للتوصيل');
  });

  it('uses the configured project name when no trade register name is available', async () => {
    vi.mocked(settingsHubService.getCompanyBranding).mockResolvedValue(null);
    vi.mocked(settingsHubService.getSystemSettings).mockResolvedValue({
      project_name_ar: 'شركة التوصيل',
      project_name_en: 'Delivery Company',
      logo_url: null,
    } as never);

    const { result } = renderHook(() => useCompanyBranding(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.branding.nameAr).toBe('شركة التوصيل');
    expect(result.current.branding.nameEn).toBe('Delivery Company');
  });
});
