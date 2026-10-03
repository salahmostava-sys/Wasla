/**
 * Salary slip actions — Preview, Print, and PDF export.
 *
 * All three operate on a standalone HTML string produced by buildSalarySlipHTML().
 * No canvas or image capture involved.
 */

// ─── Preview in iframe ──────────────────────────────────────────────────────

/**
 * Render salary slip HTML inside an existing container element using an iframe.
 *
 * Security: the payslip is pure HTML/CSS — it needs no JavaScript — so the frame
 * is NOT granted `allow-scripts`. That matters because `allow-scripts` together
 * with `allow-same-origin` voids the sandbox entirely: a `srcdoc` frame inherits
 * the parent origin, so scripted content could reach `parent.document` and strip
 * the sandbox attribute off its own frame. Withholding `allow-scripts` keeps the
 * frame inert even if something slips past DOMPurify in buildSalarySlipHTML —
 * which matters more while the installed dompurify has a known bypass advisory.
 */
export function previewSlipInIframe(container: HTMLElement, html: string): void {
  // Clear previous content safely
  container.replaceChildren();

  const iframe = document.createElement('iframe');
  iframe.style.width = '100%';
  iframe.style.height = '100%';
  iframe.style.minHeight = '600px';
  iframe.style.border = 'none';
  iframe.style.borderRadius = '8px';
  iframe.style.background = '#ffffff';
  // Same-origin only: needed so the frame can use same-origin fonts and styles.
  // Do NOT add 'allow-scripts' here — see the note above.
  //
  // setAttribute rather than `iframe.sandbox.add(...)`: the DOMTokenList
  // reflection is not implemented everywhere (jsdom returns undefined), so the
  // property form threw and made this function untestable. A single explicit
  // attribute is also harder to widen by accident than an accumulating list.
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.srcdoc = html;

  container.appendChild(iframe);
}

// ─── Export PDF ──────────────────────────────────────────────────────────────

/**
 * Export salary slip as PDF using an iframe-based print approach.
 *
 * This opens a new window with the HTML content and triggers the browser's
 * Save as PDF functionality via globalThis.print(). This approach:
 * - Produces pixel-perfect RTL Arabic output
 * - Has zero dependency on html2canvas or jsPDF for rendering
 * - Lets the browser handle PDF generation natively
 */
export function exportSlipPDF(html: string, filename: string): void {
  const printWindow = globalThis.open('', '_blank');
  if (!printWindow) {
    // Fallback: download as HTML file
    downloadAsHTML(html, filename.replaceAll('.pdf', '.html'));
    return;
  }

  const parser = new DOMParser();
  const newDoc = parser.parseFromString(html, 'text/html');
  printWindow.document.replaceChild(printWindow.document.adoptNode(newDoc.documentElement), printWindow.document.documentElement);
  printWindow.document.close();
  printWindow.document.title = filename.replaceAll('.pdf', '');

  // Wait for content to load, then trigger print
  printWindow.addEventListener('load', () => {
    setTimeout(() => {
      printWindow.print();
      // Don't auto-close — let the user control the print dialog
    }, 500);
  });
}

// ─── Base64 encoding (for server upload) ──────────────────────────────────────

/**
 * Converts a Blob to a base64 string (no `data:` prefix).
 *
 * Used to carry a generated PDF blob through `salary_slip_upload`, a plain
 * JSON server action — the private `payroll-slips` Storage bucket has no
 * client RLS at all, so there is no direct client-to-Storage upload path for
 * salary slips. The PDF must travel base64-encoded in the request body
 * instead. See `uploadSalarySlip` in `frontend/services/telegramService.ts`.
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read blob as base64'));
        return;
      }
      // readAsDataURL yields "data:<mime>;base64,<payload>" — only the payload travels.
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function downloadAsHTML(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
