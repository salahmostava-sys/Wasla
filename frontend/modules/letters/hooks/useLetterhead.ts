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
  /** Set up in settings but the image could not be loaded (deleted object, network). */
  failedImages: Extract<LetterheadPiece, 'stamp' | 'signature'>[];
  loading: boolean;
  /** Letterhead row and its images are settled: safe to print or to snapshot. */
  ready: boolean;
  /** The live letterhead could not be loaded: printing stays blocked rather than freezing an empty one. */
  error: boolean;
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

  const failedImages = useMemo(() => {
    const failed: UseLetterheadResult['failedImages'] = [];
    if (letterhead?.stampPath && stamp.isSuccess && stamp.data === null) failed.push('stamp');
    if (letterhead?.signaturePath && signature.isSuccess && signature.data === null) failed.push('signature');
    return failed;
  }, [letterhead?.stampPath, letterhead?.signaturePath, stamp.isSuccess, stamp.data, signature.isSuccess, signature.data]);
  const letterheadSettled = Boolean(snapshot) || live.isSuccess;
  const ready = !brandingLoading && letterheadSettled && !stamp.isLoading && !signature.isLoading;

  const images = useMemo<LetterImages>(() => ({ stamp: stampData, signature: signatureData }), [stampData, signatureData]);
  const missing = useMemo(() => missingLetterheadPieces(branding, letterhead), [branding, letterhead]);

  return {
    branding,
    letterhead,
    images,
    missing,
    failedImages,
    loading: brandingLoading || (!snapshot && live.isLoading) || stamp.isLoading || signature.isLoading,
    ready,
    error: !snapshot && live.isError,
  };
}
