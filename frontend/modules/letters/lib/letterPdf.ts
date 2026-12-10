import { loadJsPdf } from '@modules/salaries/lib/salaryPdfLoaders';
import { LETTER_CONTAINER_CLASS } from './buildLetterHTML';

/** A frame that never fires `load` would otherwise hang the download. */
const FRAME_LOAD_TIMEOUT_MS = 15_000;
const FONT_READY_TIMEOUT_MS = 3_000;
const DOWNLOAD_URL_LIFETIME_MS = 30_000;
/** A4 at 96 dpi; must match the `.letter-page` width in buildLetterHTML. */
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;
/** Same top/bottom page margins as the print `@page` rule in buildLetterHTML, in mm. */
export const LETTER_PDF_MARGIN_MM: [number, number, number, number] = [14, 0, 12, 0];
/** First page height between those margins (270mm at 96 dpi), so a short letter stays on one page. */
const FIRST_PAGE_HEIGHT_PX = Math.floor((270 * 96) / 25.4);
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
/** 2× keeps Arabic text crisp when printed without making the file heavy. */
const RENDER_SCALE = 2;
const JPEG_QUALITY = 0.92;

/**
 * Renders a letter document to a PDF Blob via a hidden sandboxed `srcdoc`
 * iframe and `html2canvas` rasterization (not a `blob:` URL, because CSP blocks
 * framing URLs, and not `pdf.html()`, whose built-in Helvetica breaks Arabic).
 */
export async function generateLetterPdfBlob(html: string): Promise<Blob> {
  const JsPdf = await loadJsPdf();
  const pdf = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.style.cssText = `position:fixed;left:-10000px;top:-10000px;width:${PAGE_WIDTH_PX}px;height:${PAGE_HEIGHT_PX}px;border:none`;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Letter frame did not load in time')), FRAME_LOAD_TIMEOUT_MS);
      iframe.onload = () => { clearTimeout(timer); resolve(); };
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
    });
    // Let webfonts and images settle before rasterizing, bounded so a stalled CDN never hangs.
    const fontsReady = iframe.contentDocument?.fonts?.ready;
    if (fontsReady) {
      await Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, FONT_READY_TIMEOUT_MS))]);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));

    const container = iframe.contentDocument?.querySelector(`.${LETTER_CONTAINER_CLASS}`) as HTMLElement | null;
    if (!container) throw new Error('Letter content did not load');
    // The page margins now provide the vertical space on every page; mirror the print rules.
    container.style.minHeight = `${FIRST_PAGE_HEIGHT_PX}px`;
    container.style.paddingTop = '0';
    container.style.paddingBottom = '0';
    // Rasterize instead of `pdf.html()`: that path re-draws text with jsPDF's built-in
    // Helvetica, which has no Arabic glyphs (the PDF came out as mojibake). A canvas
    // keeps the browser's own Arabic shaping, RTL layout and webfonts.
    const html2canvas = (await import('html2canvas')).default;
    const canvas = await html2canvas(container, {
      scale: RENDER_SCALE,
      useCORS: true,
      backgroundColor: '#ffffff',
      windowWidth: PAGE_WIDTH_PX,
      width: PAGE_WIDTH_PX,
    });
    addCanvasPages(pdf, canvas);
    const blob = pdf.output('blob');
    if (!blob.size) throw new Error('The generated letter PDF is empty');
    return blob;
  } finally {
    iframe.remove();
  }
}

type JsPdfDoc = InstanceType<Awaited<ReturnType<typeof loadJsPdf>>>;

/** Slices the rendered letter into A4 pages between the top/bottom page margins. */
function addCanvasPages(pdf: JsPdfDoc, canvas: HTMLCanvasElement): void {
  const [marginTop, , marginBottom] = LETTER_PDF_MARGIN_MM;
  const sliceHeightMm = A4_HEIGHT_MM - marginTop - marginBottom;
  const pxPerMm = canvas.width / A4_WIDTH_MM;
  const sliceHeightPx = Math.floor(sliceHeightMm * pxPerMm);
  if (canvas.width <= 0 || canvas.height <= 0 || sliceHeightPx <= 0) {
    throw new Error('The generated letter PDF is empty');
  }

  for (let offsetPx = 0, page = 0; offsetPx < canvas.height; offsetPx += sliceHeightPx, page++) {
    const heightPx = Math.min(sliceHeightPx, canvas.height - offsetPx);
    // Skip a trailing sliver of a few pixels so rounding never adds a blank page.
    if (page > 0 && heightPx < 4) break;
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = heightPx;
    const context = slice.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable');
    context.drawImage(canvas, 0, offsetPx, canvas.width, heightPx, 0, 0, canvas.width, heightPx);
    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL('image/jpeg', JPEG_QUALITY), 'JPEG', 0, marginTop, A4_WIDTH_MM, heightPx / pxPerMm);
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
