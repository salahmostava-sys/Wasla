import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { letterheadService } from '@services/letterheadService';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { missingLetterheadPieces, type LetterheadPiece } from '../lib/letterheadStatus';
import type { LetterheadSnapshot, LetterImages } from '../types/letter.types';

export interface UseLetterheadResult {
  branding: CompanyBranding;
  letterhead: LetterheadSnapshot | null;
  images: LetterImages;
  missing: LetterheadPiece[];
  loading: boolean;
}

function useImage(path: string | null | undefined) {
  const { enabled } = useAuthQueryGate();
  return useQuery({
    queryKey: settingsQueryKeys.letterheadImage(path ?? ''),
    queryFn: () => letterheadService.getLetterheadImageDataUrl(path ?? ''),
    enabled: enabled && Boolean(path),
    staleTime: 5 * 60_000,
  });
}

/**
 * Company header + letterhead for a letter. A saved letter passes its frozen
 * `snapshot` so it re-prints with the manager and images it was issued with.
 */
export function useLetterhead(snapshot?: LetterheadSnapshot | null): UseLetterheadResult {
  const { enabled } = useAuthQueryGate();
  const { branding, loading: brandingLoading } = useCompanyBranding();
  const live = useQuery({
    queryKey: settingsQueryKeys.letterhead,
    queryFn: () => letterheadService.getLetterhead(),
    enabled: enabled && !snapshot,
    staleTime: 5 * 60_000,
  });

  const letterhead = snapshot ?? live.data ?? null;
  const stamp = useImage(letterhead?.stampPath);
  const signature = useImage(letterhead?.signaturePath);
  const stampData = stamp.data ?? null;
  const signatureData = signature.data ?? null;

  const images = useMemo<LetterImages>(() => ({ stamp: stampData, signature: signatureData }), [stampData, signatureData]);
  const missing = useMemo(() => missingLetterheadPieces(branding, letterhead), [branding, letterhead]);

  return {
    branding,
    letterhead,
    images,
    missing,
    loading: brandingLoading || (!snapshot && live.isLoading),
  };
}
