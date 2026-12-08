import { describe, expect, it } from 'vitest';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import { missingLetterheadPieces } from './letterheadStatus';

const branding: CompanyBranding = {
  nameAr: 'شركة النخبة',
  nameEn: 'Elite',
  unifiedNumber: '700',
  crNumber: '1010101010',
  taxNumber: '300',
  address: 'الرياض',
  logoUrl: 'https://example.test/logo.png',
};

const letterhead = {
  managerName: 'خالد',
  managerTitle: 'المدير العام',
  stampPath: 'stamp-1.png',
  signaturePath: 'signature-1.png',
};

describe('missingLetterheadPieces', () => {
  it('reports nothing when the letterhead is complete', () => {
    expect(missingLetterheadPieces(branding, letterhead)).toEqual([]);
  });

  it('reports every letterhead-only piece when no letterhead row exists', () => {
    expect(new Set(missingLetterheadPieces(branding, null))).toEqual(
      new Set(['managerName', 'managerTitle', 'stamp', 'signature']),
    );
  });

  it('reports company pieces from the branding', () => {
    const bare = { ...branding, crNumber: '', logoUrl: null };
    expect(new Set(missingLetterheadPieces(bare, letterhead))).toEqual(new Set(['crNumber', 'logo']));
  });

  it('treats the product-name fallback as a missing company name', () => {
    expect(missingLetterheadPieces({ ...branding, nameAr: 'وصلة' }, letterhead)).toContain('companyName');
  });

  it('treats whitespace-only manager fields as missing', () => {
    expect(missingLetterheadPieces(branding, { ...letterhead, managerName: '  ' })).toEqual(['managerName']);
  });
});
