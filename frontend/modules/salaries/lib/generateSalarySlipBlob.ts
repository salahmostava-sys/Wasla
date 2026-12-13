import { loadJsPdf } from '@modules/salaries/lib/salaryPdfLoaders';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';

/** A slip frame that never fires `load` would otherwise stall a whole batch silently. */
const SLIP_LOAD_TIMEOUT_MS = 15_000;

/**
 * Renders one employee's salary-slip PDF as a Blob, to send rather than to print.
 *
 * Mirrors the per-row render step inside `useBatchPdfExport` (same hidden-iframe
 * sizing and `pdf.html()` call), but as a single awaitable function instead of an
 * effect-driven queue: that hook is wired specifically to its ZIP-download state
 * machine (`batchQueue`/`batchIndex`/`batchZip`), and reusing it here would mean
 * faking that state for one row at a time. Callers that need many slips in
 * sequence (like the Telegram send panel) simply `await` this in a loop.
 */
export async function generateSalarySlipBlob(
  row: SalaryRow,
  monthLabel: string,
  projectName: string,
  branding: CompanyBranding | undefined,
  template: SalarySlipTemplate | null | undefined,
): Promise<Blob> {
  const { buildBatchSlipHTML } = await import('@modules/salaries/lib/buildBatchSlipHTML');
  const html = buildBatchSlipHTML(row, monthLabel, projectName, branding, template ?? undefined);

  const JsPdf = await loadJsPdf();
  const pdf = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const iframe = document.createElement('iframe');
  // Disallow script execution while keeping same-origin DOM access for pdf.html().
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.style.cssText = 'position:fixed;left:-10000px;top:-10000px;width:794px;height:1123px;border:none';
  document.body.appendChild(iframe);

  try {
    // srcdoc, not a blob: URL. The CSP sets `frame-src 'none'`, which blocks a frame
    // navigating to any URL (blob: included), so a blob-backed frame was blocked and no
    // slip ever rendered. A srcdoc document is not fetched, so frame-src does not
    // apply; it still inherits the page's CSP and origin, so contentDocument stays
    // readable for pdf.html().
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Salary slip frame did not load in time')), SLIP_LOAD_TIMEOUT_MS);
      iframe.onload = () => { clearTimeout(timer); resolve(); };
      iframe.srcdoc = html;
    });
    // Let webfonts/layout settle before rasterizing — matches the delay
    // useBatchPdfExport uses for the same reason.
    await new Promise((resolve) => setTimeout(resolve, 200));

    const container = iframe.contentDocument?.querySelector('.slip-container') as HTMLElement | null;
    if (!container) throw new Error('Salary slip content did not load');
    await pdf.html(container, { x: 5, y: 5, width: 190, windowWidth: 700 });
    return pdf.output('blob');
  } finally {
    try { iframe.remove(); } catch { /* already removed */ }
  }
}
