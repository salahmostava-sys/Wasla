/**
 * buildLetterHTML — the one A4 document used for the live preview, printing and
 * the PDF. Standalone HTML with inline styles (print frames never see the app
 * stylesheet). Every interpolated value goes through `escapeHtml`; stamp and
 * signature are accepted only as base64 `data:` images.
 */

import { escapeHtml } from '@shared/lib/security';
import { buildCompanyFooterHtml, buildCompanyHeaderHtml, type CompanyBranding } from '@shared/lib/documentBranding';
import { PRINT_COLORS, PRINT_FONT_STYLESHEET_HREF } from '@shared/lib/printing';
import { formatLetterDates } from './letterDates';
import { LETTER_NUMBER_PENDING } from './letterNumber';
import type { LetterDocument, LetterheadSnapshot, LetterImages } from '../types/letter.types';

export const LETTER_CONTAINER_CLASS = 'letter-page';

const SAFE_IMAGE_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const safeImage = (src: string | null | undefined): string | null => (src && SAFE_IMAGE_SRC.test(src) ? src : null);

/** Escaped text with newlines as `<br>`. */
const multiline = (text: string): string => escapeHtml(text.trim()).replaceAll(/\r?\n/g, '<br>');

const LETTER_CSS = `
  @page { size: A4; margin: 14mm 0 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #ffffff; }
  body { font-family: 'Alexandria', system-ui, sans-serif; color: ${PRINT_COLORS.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .${LETTER_CONTAINER_CLASS} { position: relative; width: 794px; min-height: 1123px; margin: 0 auto; padding: 48px 56px 40px; display: flex; flex-direction: column; direction: rtl; font-size: 15px; line-height: 2; overflow: hidden; }
  /* Printed: the page margins above give every page (not just the first) its top and bottom
     space; the container drops its own vertical padding and fills exactly the first page. */
  @media print { .${LETTER_CONTAINER_CLASS} { min-height: 270mm; padding-top: 0; padding-bottom: 0; overflow: visible; } }
  .letter-meta { display: flex; justify-content: flex-end; margin: 4px 0 22px; }
  .letter-meta table { border-collapse: collapse; font-size: 13px; line-height: 1.8; }
  .letter-meta th { text-align: start; font-weight: 600; color: ${PRINT_COLORS.muted}; padding-inline-end: 10px; white-space: nowrap; }
  .letter-meta td { font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Alexandria', monospace; white-space: nowrap; }
  .letter-recipient { font-weight: 700; font-size: 16px; }
  .letter-salutation { margin-top: 6px; }
  .letter-subject { margin: 18px 0 14px; text-align: center; font-weight: 700; font-size: 16px; }
  .letter-subject span { border-bottom: 1.5px solid ${PRINT_COLORS.ink}; padding-bottom: 2px; }
  .letter-body { text-align: justify; overflow-wrap: anywhere; white-space: normal; }
  .letter-closing { margin-top: 20px; text-align: center; }
  .letter-sign { margin-top: 28px; margin-inline-start: auto; width: 280px; text-align: center; position: relative; min-height: 150px; }
  .letter-signatures { display: flex; justify-content: space-between; gap: 32px; margin-top: 28px; break-inside: avoid; }
  .letter-signatures .letter-sign { display: flex; flex-direction: column; width: 44%; margin: 0; }
  .letter-signatures .letter-sign-line { margin-top: auto; }
  .letter-signatures .letter-sign-caption { min-height: 24px; }
  .letter-sign-title { font-weight: 700; }
  .letter-sign-name { margin-top: 2px; }
  .letter-signature { display: block; max-height: 70px; max-width: 200px; margin: 6px auto 0; object-fit: contain; }
  .letter-signature-space { height: 70px; }
  .letter-sign-line { border-top: 1px solid #555; margin: 4px 0 0; }
  .letter-sign-caption { margin-top: 4px; font-size: 12px; color: #444; }
  .letter-stamp { position: absolute; inset-inline-start: -40px; top: 34px; max-height: 120px; max-width: 120px; object-fit: contain; opacity: 0.9; }
  .letter-spacer { flex: 1; min-height: 24px; }
  .letter-cancelled { position: absolute; top: 42%; left: 0; right: 0; text-align: center; transform: rotate(-24deg); font-size: 140px; font-weight: 800; color: rgba(185, 28, 28, 0.16); pointer-events: none; }
`;

/** Shown when the letterhead has no manager title, so the block is never untitled. */
export const DEFAULT_MANAGER_TITLE = 'مدير المؤسسة';
export const SIGNATURE_CAPTION = 'التوقيع والختم';

/**
 * Title and name, then the signature (image, or blank room to sign by hand) over a
 * signing line captioned «التوقيع والختم»; the stamp overlaps the signature area.
 */
function signatureBlock(letterhead: LetterheadSnapshot | null, images: LetterImages): string {
  return `
    <div class="letter-sign">
      <div class="letter-sign-title">${escapeHtml(managerTitle(letterhead))}</div>
      ${textDiv('letter-sign-name', letterhead?.managerName)}
      ${imageOr('letter-signature', images.signature, '<div class="letter-signature-space"></div>')}
      <div class="letter-sign-line"></div>
      <div class="letter-sign-caption">${SIGNATURE_CAPTION}</div>
      ${imageOr('letter-stamp', images.stamp, '')}
    </div>`;
}

function closingBlock(doc: LetterDocument, letterhead: LetterheadSnapshot | null, images: LetterImages): string {
  if (doc.companySigned === false) return '';
  const closing = '<div class="letter-closing">وتقبلوا فائق الاحترام والتقدير،</div>';
  const official = signatureBlock(letterhead, images);
  if (doc.templateKey !== 'payment_voucher') return closing + official;
  return `${closing}
    <div class="letter-signatures">
      <div class="letter-sign">
        <div class="letter-sign-title">توقيع المستلم</div>
        <div class="letter-signature-space"></div>
        <div class="letter-sign-line"></div>
        <div class="letter-sign-caption" aria-hidden="true"></div>
      </div>
      ${official}
    </div>`;
}

function managerTitle(letterhead: LetterheadSnapshot | null): string {
  return letterhead?.managerTitle?.trim() || DEFAULT_MANAGER_TITLE;
}

/** An escaped `<div>` for a non-blank value, else nothing. */
function textDiv(className: string, value: string | undefined): string {
  const text = value?.trim();
  return text ? `<div class="${className}">${escapeHtml(text)}</div>` : '';
}

/** The image when its source is a safe `data:` URL, else the fallback markup. */
function imageOr(className: string, source: string | null, fallback: string): string {
  const src = safeImage(source);
  return src ? `<img class="${className}" src="${src}" alt="" />` : fallback;
}

export interface LetterPrintParts {
  title: string;
  css: string;
  /** Escaped markup for `<body>`: the `.letter-page` container. */
  bodyHtml: string;
}

/** The letter split for `printInIframe` (title, stylesheet, body markup). */
export function buildLetterPrintParts(
  doc: LetterDocument,
  branding: CompanyBranding,
  letterhead: LetterheadSnapshot | null,
  images: LetterImages,
): LetterPrintParts {
  const { gregorian, hijri } = formatLetterDates(doc.date);
  const number = doc.number?.trim() || LETTER_NUMBER_PENDING;
  const recipient = doc.recipient.trim();
  const salutation = doc.salutation.trim();
  const subject = doc.subject.trim();
  // Older vouchers stored the recipient's signing line in the body.
  const body = doc.templateKey === 'payment_voucher'
    ? doc.body.replace(/(?:^|\r?\n)توقيع المستلم:\s*\.{2,}\s*$/, '')
    : doc.body;

  const bodyHtml = `
<div class="${LETTER_CONTAINER_CLASS}">
  ${buildCompanyHeaderHtml(branding)}
  <div class="letter-meta">
    <table>
      <tr><th>الرقم:</th><td>${escapeHtml(number)}</td></tr>
      <tr><th>التاريخ:</th><td>${escapeHtml(gregorian)}</td></tr>
      <tr><th>الموافق:</th><td>${escapeHtml(hijri)}</td></tr>
    </table>
  </div>
  ${recipient ? `<div class="letter-recipient">${multiline(recipient)}</div>` : ''}
  ${salutation ? `<div class="letter-salutation">${multiline(salutation)}</div>` : ''}
  ${subject ? `<div class="letter-subject"><span>الموضوع: ${escapeHtml(subject)}</span></div>` : ''}
  <div class="letter-body">${multiline(body)}</div>
  ${closingBlock(doc, letterhead, images)}
  <div class="letter-spacer"></div>
  ${buildCompanyFooterHtml(branding)}
  ${doc.cancelled ? '<div class="letter-cancelled">ملغى</div>' : ''}
</div>`;

  return { title: subject || number, css: LETTER_CSS, bodyHtml };
}

/** Standalone HTML document: the preview `srcdoc` and the PDF source. */
export function buildLetterHTML(
  doc: LetterDocument,
  branding: CompanyBranding,
  letterhead: LetterheadSnapshot | null,
  images: LetterImages,
): string {
  const { title, css, bodyHtml } = buildLetterPrintParts(doc, branding, letterhead, images);
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${escapeHtml(PRINT_FONT_STYLESHEET_HREF)}" />
<style>${css}</style>
</head>
<body>${bodyHtml}
</body>
</html>`;
}
