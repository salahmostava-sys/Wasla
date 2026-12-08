import { loadJsPdf } from '@modules/salaries/lib/salaryPdfLoaders';
import { LETTER_CONTAINER_CLASS } from './buildLetterHTML';

/** A frame that never fires `load` would otherwise hang the download. */
const FRAME_LOAD_TIMEOUT_MS = 15_000;
/** A4 at 96 dpi; must match the `.letter-page` width in buildLetterHTML. */
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;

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
  document.body.appendChild(iframe);

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Letter frame did not load in time')), FRAME_LOAD_TIMEOUT_MS);
      iframe.onload = () => { clearTimeout(timer); resolve(); };
      iframe.srcdoc = html;
    });
    // Let webfonts and images settle before rasterizing.
    await iframe.contentDocument?.fonts?.ready;
    await new Promise((resolve) => setTimeout(resolve, 200));

    const container = iframe.contentDocument?.querySelector(`.${LETTER_CONTAINER_CLASS}`) as HTMLElement | null;
    if (!container) throw new Error('Letter content did not load');
    await pdf.html(container, { x: 0, y: 0, width: 210, windowWidth: PAGE_WIDTH_PX, autoPaging: 'text' });
    return pdf.output('blob');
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
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
