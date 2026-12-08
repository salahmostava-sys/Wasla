import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLetterhead } from './useLetterhead';

const { getLetterhead, getLetterheadImageDataUrl } = vi.hoisted(() => ({
  getLetterhead: vi.fn(),
  getLetterheadImageDataUrl: vi.fn(),
}));

vi.mock('@services/letterheadService', () => ({ letterheadService: { getLetterhead, getLetterheadImageDataUrl } }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ enabled: true, userId: 'u1' }) }));
vi.mock('@shared/hooks/useCompanyBranding', () => ({
  useCompanyBranding: () => ({
    branding: { nameAr: 'شركة', nameEn: 'Co', unifiedNumber: '', crNumber: '1', taxNumber: '', address: '', logoUrl: 'https://x/logo.png' },
    loading: false,
  }),
}));

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

describe('useLetterhead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLetterhead.mockResolvedValue({ managerName: 'خالد', managerTitle: 'المدير', stampPath: 'stamp-1.png', signaturePath: 'sig-1.png' });
  });

  it('loads stamp and signature as data URLs', async () => {
    getLetterheadImageDataUrl.mockResolvedValue(PNG);
    const { result } = renderHook(() => useLetterhead(), { wrapper });
    await waitFor(() => expect(result.current.images).toEqual({ stamp: PNG, signature: PNG }));
    expect(result.current.missing).toEqual([]);
  });

  it('leaves an image empty when it cannot be loaded', async () => {
    getLetterheadImageDataUrl.mockImplementation(async (path: string) => (path === 'stamp-1.png' ? null : PNG));
    const { result } = renderHook(() => useLetterhead(), { wrapper });
    await waitFor(() => expect(result.current.images.signature).toBe(PNG));
    expect(result.current.images.stamp).toBeNull();
  });

  it('uses a frozen snapshot instead of the live letterhead', async () => {
    getLetterheadImageDataUrl.mockResolvedValue(PNG);
    const snapshot = { managerName: 'مدير قديم', managerTitle: 'م', stampPath: 'old.png', signaturePath: null };
    const { result } = renderHook(() => useLetterhead(snapshot), { wrapper });
    expect(result.current.letterhead).toEqual(snapshot);
    await waitFor(() => expect(getLetterheadImageDataUrl).toHaveBeenCalledWith('old.png'));
    expect(getLetterheadImageDataUrl).not.toHaveBeenCalledWith('stamp-1.png');
  });

  it('reports missing pieces when no letterhead row exists', async () => {
    getLetterhead.mockResolvedValue(null);
    const { result } = renderHook(() => useLetterhead(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.missing).toEqual(expect.arrayContaining(['managerName', 'stamp', 'signature']));
  });

  it('is ready only once the letterhead and its images have loaded', async () => {
    const pending: Array<(value: string) => void> = [];
    getLetterheadImageDataUrl.mockImplementation(() => new Promise<string>((resolve) => { pending.push(resolve); }));
    const { result } = renderHook(() => useLetterhead(), { wrapper });
    await waitFor(() => expect(result.current.letterhead?.stampPath).toBe('stamp-1.png'));
    expect(result.current.ready).toBe(false);
    await waitFor(() => expect(pending).toHaveLength(2));
    for (const resolve of pending) resolve(PNG);
    await waitFor(() => expect(result.current.ready).toBe(true));
  });

  it('reports a configured image that could not be loaded', async () => {
    getLetterheadImageDataUrl.mockImplementation(async (path: string) => (path === 'stamp-1.png' ? null : PNG));
    const { result } = renderHook(() => useLetterhead(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failedImages).toEqual(['stamp']);
    expect(result.current.missing).not.toContain('stamp');
  });
});
