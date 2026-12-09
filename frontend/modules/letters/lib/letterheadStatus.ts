import type { CompanyBranding } from '@shared/lib/documentBranding';
import type { LetterheadSnapshot } from '../types/letter.types';

export type LetterheadPiece =
  | 'companyName'
  | 'crNumber'
  | 'logo'
  | 'managerName'
  | 'managerTitle'
  | 'stamp'
  | 'signature';

/** `tradeRegisterToBranding` falls back to the product name when no company is set. */
const PRODUCT_NAME_FALLBACK = 'وصلة';

const isBlank = (value: string | null | undefined) => !value?.trim();

/** Which parts of an official letterhead are not set up yet. */
export function missingLetterheadPieces(
  branding: CompanyBranding,
  letterhead: LetterheadSnapshot | null,
): LetterheadPiece[] {
  const missing: LetterheadPiece[] = [];
  if (isBlank(branding.nameAr) || branding.nameAr.trim() === PRODUCT_NAME_FALLBACK) missing.push('companyName');
  if (isBlank(branding.crNumber)) missing.push('crNumber');
  if (isBlank(branding.logoUrl)) missing.push('logo');
  if (isBlank(letterhead?.managerName)) missing.push('managerName');
  if (isBlank(letterhead?.managerTitle)) missing.push('managerTitle');
  if (isBlank(letterhead?.stampPath)) missing.push('stamp');
  if (isBlank(letterhead?.signaturePath)) missing.push('signature');
  return missing;
}

/** A stored `letterhead` jsonb may be `{}` (column default); treat that as no snapshot. */
export function asLetterheadSnapshot(value: unknown): LetterheadSnapshot | null {
  if (!value || typeof value !== 'object' || !('managerName' in value)) return null;
  return value as LetterheadSnapshot;
}
