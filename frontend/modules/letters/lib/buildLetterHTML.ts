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
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; background: #ffffff; }
  body { font-family: 'Alexandria', system-ui, sans-serif; color: ${PRINT_COLORS.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .${LETTER_CONTAINER_CLASS} { position: relative; width: 794px; min-height: 1123px; margin: 0 auto; padding: 52px 56px 44px; display: flex; flex-direction: column; direction: rtl; font-size: 15px; line-height: 2; overflow: hidden; }
  /* Printed: zero @page margin suppresses browser-injected date/title/URL headers and footers
     while filling the full A4 sheet; the container applies symmetric page margins directly. */
  @media print {
    html, body { width: 100%; margin: 0; padding: 0; }
    .${LETTER_CONTAINER_CLASS} { width: 100%; min-height: 296mm; margin: 0; padding: 14mm 15mm 12mm; overflow: visible; }
  }
  .letter-meta { display: flex; justify-content: flex-end; margin: 4px 0 22px; }
  .letter-meta table { border-collapse: collapse; font-size: 13px; line-height: 1.8; }
  .letter-meta th { text-align: start; font-weight: 600; color: ${PRINT_COLORS.muted}; padding-inline-end: 10px; white-space: nowrap; }
  .letter-meta td { font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Alexandria', monospace; white-space: nowrap; }
  .letter-recipient { font-weight: 700; font-size: 16px; }
  .letter-salutation { margin-top: 6px; }
  .letter-subject { margin: 18px 0 14px; text-align: center; font-weight: 700; font-size: 16px; break-after: avoid; }
  .letter-body { text-align: justify; overflow-wrap: anywhere; white-space: normal; orphans: 2; widows: 2; }
  .letter-closing { margin-top: 20px; text-align: center; }
  .letter-sign { margin-top: 28px; margin-inline-start: auto; width: 220px; text-align: center; position: relative; min-height: 150px; break-inside: avoid; }
  .letter-signatures { display: flex; justify-content: space-around; gap: 32px; margin-top: 28px; break-inside: avoid; }
  .letter-signatures .letter-sign { display: flex; flex-direction: column; width: 220px; margin: 0; }
  .letter-signatures .letter-sign-caption { min-height: 24px; }
  .letter-sign-title { font-weight: 700; }
  .letter-sign-name { margin-top: 2px; }
  .letter-signature { display: block; max-height: 70px; max-width: 150px; margin: 6px auto 0; object-fit: contain; }
  .letter-signature-space { height: 70px; }
  .letter-sign-line { width: 150px; max-width: 100%; border-top: 1px solid #555; margin: 4px auto 0; }
  .letter-signatures .letter-sign-line { margin-top: auto; }
  .letter-sign-caption { margin-top: 4px; font-size: 12px; color: #444; }
  .letter-stamp { position: absolute; inset-inline-start: -24px; top: 34px; max-height: 120px; max-width: 120px; object-fit: contain; opacity: 0.9; }
  .letter-stamp-only { margin-top: 20px; margin-inline-start: auto; width: 160px; text-align: center; break-inside: avoid; }
  .letter-stamp-standalone { display: block; max-height: 120px; max-width: 120px; margin: 0 auto; object-fit: contain; opacity: 0.9; }
  .letter-prepared-by { margin-bottom: 6px; font-size: 11px; color: ${PRINT_COLORS.muted}; text-align: start; }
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
function signatureBlock(letterhead: LetterheadSnapshot | null, signatureSrc: string | null, stampSrc: string | null): string {
  return `
    <div class="letter-sign">
      <div class="letter-sign-title">${escapeHtml(managerTitle(letterhead))}</div>
      ${textDiv('letter-sign-name', letterhead?.managerName)}
      ${imageOr('letter-signature', signatureSrc, '<div class="letter-signature-space"></div>')}
      <div class="letter-sign-line"></div>
      <div class="letter-sign-caption">${SIGNATURE_CAPTION}</div>
      ${imageOr('letter-stamp', stampSrc, '')}
    </div>`;
}

function recipientSignBlock(): string {
  return `
    <div class="letter-sign">
      <div class="letter-sign-title">توقيع المستلم</div>
      <div class="letter-signature-space"></div>
      <div class="letter-sign-line"></div>
      <div class="letter-sign-caption" aria-hidden="true"></div>
    </div>`;
}

function standaloneStampBlock(stampSrc: string | null): string {
  const safe = safeImage(stampSrc);
  if (!safe) return '';
  return `<div class="letter-stamp-only"><img class="letter-stamp-standalone" src="${safe}" alt="" /></div>`;
}

function closingBlock(doc: LetterDocument, letterhead: LetterheadSnapshot | null, images: LetterImages): string {
  if (doc.companySigned === false) {
    const standaloneStamp = doc.stampApproved === true ? images.stamp : null;
    if (doc.templateKey === 'payment_voucher') {
      return `
        <div class="letter-signatures">
          ${recipientSignBlock()}
          ${standaloneStampBlock(standaloneStamp)}
        </div>`;
    }
    return standaloneStampBlock(standaloneStamp);
  }
  const stampSrc = doc.stampApproved === false ? null : images.stamp;
  const closing = '<div class="letter-closing">وتقبلوا فائق الاحترام والتقدير،</div>';
  const official = signatureBlock(letterhead, images.signature, stampSrc);
  if (doc.templateKey !== 'payment_voucher') return closing + official;
  return `${closing}
    <div class="letter-signatures">
      ${recipientSignBlock()}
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
  ${subject ? `<h1 class="letter-subject">${escapeHtml(subject)}</h1>` : ''}
  <div class="letter-body">${multiline(body)}</div>
  ${closingBlock(doc, letterhead, images)}
  <div class="letter-spacer"></div>
  ${doc.preparedByName?.trim() ? `<div class="letter-prepared-by">أُعدّ بواسطة: ${escapeHtml(doc.preparedByName.trim())}</div>` : ''}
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
