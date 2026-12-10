import { loadJsPdf } from '@modules/salaries/lib/salaryPdfLoaders';
import { LETTER_CONTAINER_CLASS } from './buildLetterHTML';

/** A frame that never fires `load` would otherwise hang the download. */
const FRAME_LOAD_TIMEOUT_MS = 15_000;
const DOWNLOAD_URL_LIFETIME_MS = 30_000;
/** A4 at 96 dpi; must match the `.letter-page` width in buildLetterHTML. */
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;
/** Same top/bottom page margins as the print `@page` rule in buildLetterHTML, in mm. */
export const LETTER_PDF_MARGIN_MM: [number, number, number, number] = [14, 0, 12, 0];
/** First page height between those margins (270mm at 96 dpi), so a short letter stays on one page. */
const FIRST_PAGE_HEIGHT_PX = Math.floor((270 * 96) / 25.4);

/**
 * Renders a letter document to a PDF Blob, with the same hidden-iframe +
 * `pdf.html()` mechanics as salary slips (`generateSalarySlipBlob`): srcdoc,
 * not a blob: URL, because the CSP blocks framing URLs.
 */
export async function generateLetterPdfBlob(html: string): Promise<Blob> {
  const JsPdf = await loadJsPdf();
  const pdf = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const iframe = document.createElement('iframe');
  iframe.style.cssText = `position:fixed;left:-10000px;top:-10000px;width:${PAGE_WIDTH_PX}px;height:${PAGE_HEIGHT_PX}px;border:none`;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Letter frame did not load in time')), FRAME_LOAD_TIMEOUT_MS);
      iframe.onload = () => { clearTimeout(timer); resolve(); };
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
    });
    // Let webfonts and images settle before rasterizing.
    await iframe.contentDocument?.fonts?.ready;
    await new Promise((resolve) => setTimeout(resolve, 200));

    const container = iframe.contentDocument?.querySelector(`.${LETTER_CONTAINER_CLASS}`) as HTMLElement | null;
    if (!container) throw new Error('Letter content did not load');
    // The page margins now provide the vertical space on every page; mirror the print rules.
    container.style.minHeight = `${FIRST_PAGE_HEIGHT_PX}px`;
    container.style.paddingTop = '0';
    container.style.paddingBottom = '0';
    await pdf.html(container, {
      x: 0,
      y: 0,
      margin: LETTER_PDF_MARGIN_MM,
      width: 210,
      windowWidth: PAGE_WIDTH_PX,
      autoPaging: 'text',
    });
    const blob = pdf.output('blob');
    if (!blob.size) throw new Error('The generated letter PDF is empty');
    return blob;
  } finally {
    iframe.remove();
  }
}

/** `2026/0007` → `letter-2026-0007.pdf`. */
export function letterPdfFileName(letterNumber: string): string {
  return `letter-${letterNumber.replaceAll(/[^0-9A-Za-z]+/g, '-')}.pdf`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // The browser can consume the download URL after the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
  }
}
