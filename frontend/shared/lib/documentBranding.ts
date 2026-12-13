/**
 * Company (client establishment) branding for printed documents.
 *
 * The bilingual header block is built from the company's saved establishment
 * data — Arabic on the right, English on the left — and is emitted directly by
 * the document builders (with inline styles), NOT typed into a sanitized
 * header_html field. This keeps every printed document carrying the CLIENT
 * COMPANY identity (name, unified/700 number, CR, VAT) — never the software's
 * name «وصلة», which is only a last-resort fallback when no company is set.
 */

import { escapeHtml } from '@shared/lib/security';

// Program (software) name — used only as a fallback so a document is never blank.
const PRODUCT_NAME_AR = 'وصلة';
const PRODUCT_NAME_EN = 'Wasla';

export interface CompanyBranding {
  nameAr: string;
  nameEn: string;
  unifiedNumber: string;
  crNumber: string;
  taxNumber: string;
  address: string;
  logoUrl?: string | null;
}

interface TradeRegisterLike {
  name?: string | null;
  name_en?: string | null;
  mol_establishment_number?: string | null;
  cr_number?: string | null;
  tax_number?: string | null;
  address?: string | null;
  logo_url?: string | null;
}

export function tradeRegisterToBranding(
  record: TradeRegisterLike | null | undefined,
  logoUrl?: string | null,
): CompanyBranding {
  const nameAr = record?.name?.trim() || PRODUCT_NAME_AR;
  return {
    nameAr,
    nameEn: record?.name_en?.trim() || record?.name?.trim() || PRODUCT_NAME_EN,
    // The Saudi unified establishment number (700) is stored as mol_establishment_number.
    unifiedNumber: record?.mol_establishment_number?.trim() || '',
    crNumber: record?.cr_number?.trim() || '',
    taxNumber: record?.tax_number?.trim() || '',
    address: record?.address?.trim() || '',
    logoUrl: logoUrl?.trim() || record?.logo_url?.trim() || null,
  };
}

function metaLine(label: string, value: string): string {
  if (!value) return '';
  return `<div style="font-size:11px;color:#334155;line-height:1.6;">${escapeHtml(label)}: <span style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,'Alexandria',monospace;">${escapeHtml(value)}</span></div>`;
}

const SAFE_DATA_LOGO_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function allowedLogoHttpsOrigin(): string | null {
  const configured = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
}

function isSafeLogoUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || /[\s"'<>]/.test(trimmed)) return false;
  if (SAFE_DATA_LOGO_URL.test(trimmed)) return true;
  // Allow app-relative single-slash paths, explicitly rejecting protocol-relative `//host/...`.
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const allowedOrigin = allowedLogoHttpsOrigin();
      if (allowedOrigin) return parsed.origin === allowedOrigin;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Bilingual company header: Arabic identity on the right, English on the left,
 * and company logo in the center.
 * Emitted with inline styles so it survives in raw print windows.
 */
export function buildCompanyHeaderHtml(branding: CompanyBranding): string {
  const arabic = [
    `<div style="font-size:16px;font-weight:800;color:#0f172a;line-height:1.3;">${escapeHtml(branding.nameAr)}</div>`,
    metaLine('س.ت (السجل التجاري)', branding.crNumber),
    metaLine('الرقم الضريبي', branding.taxNumber),
    metaLine('الرقم الموحّد', branding.unifiedNumber),
  ].filter(Boolean).join('');

  const english = [
    `<div style="font-size:16px;font-weight:800;color:#0f172a;line-height:1.3;">${escapeHtml(branding.nameEn)}</div>`,
    metaLine('C.R.', branding.crNumber),
    metaLine('VAT', branding.taxNumber),
    metaLine('Unified No.', branding.unifiedNumber),
  ].filter(Boolean).join('');

  const safeLogoUrl = isSafeLogoUrl(branding.logoUrl) ? branding.logoUrl.trim() : null;
  const logoHtml = safeLogoUrl
    ? `<div style="flex:0 0 auto;text-align:center;max-width:150px;padding:0 8px;display:flex;align-items:center;justify-content:center;">
         <img src="${escapeHtml(safeLogoUrl)}" alt="Logo" style="max-height:65px;max-width:140px;object-fit:contain;" />
       </div>`
    : '';

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
      <div style="flex:1;text-align:right;direction:rtl;">${arabic}</div>
      ${logoHtml}
      <div style="flex:1;text-align:left;direction:ltr;">${english}</div>
    </div>`;
}

/** Footer line carrying the company address (empty string when no address is set). */
export function buildCompanyFooterHtml(branding: CompanyBranding): string {
  if (!branding.address?.trim()) return '';
  const lines = branding.address.trim().split('\n').map(l => escapeHtml(l.trim())).filter(Boolean).join('<br/>');
  return `<div style="text-align:center;font-size:11px;color:#64748b;line-height:1.6;border-top:1px solid #e2e8f0;padding-top:10px;margin-top:auto;">${lines}</div>`;
}
