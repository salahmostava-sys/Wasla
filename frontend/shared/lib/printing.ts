/**
 * Printing primitives.
 *
 * Every print path in the app renders into a hidden same-document iframe rather
 * than `window.open('', '_blank')`. Popups are the older approach and fail in
 * two ways the iframe does not: a popup blocker turns the print button into a
 * silent no-op, and the opened window is frequently never closed.
 *
 * `printInIframe` owns the iframe lifecycle; `printHtmlTable` and
 * `printHtmlDocument` are the two ways callers supply content.
 */

/**
 * The webfont stylesheet every print document needs.
 *
 * `@font-face` rules do not cross document boundaries: the iframe below is a fresh
 * about:blank document, so the `font-family: 'Noto Sans Arabic'` that BASE_PRINT_CSS and every
 * caller's own stylesheet declare resolved to a system font — the family was simply
 * unknown inside the frame. Loading it here fixes all print paths at once instead of
 * each caller remembering to.
 *
 * The URL is byte-identical to the one in index.html on purpose: the host page has
 * already fetched this stylesheet and its woff2 files, so the frame's copy is a cache
 * hit and the faces are in place well inside `printDelayMs`.
 */
export const PRINT_FONT_STYLESHEET_HREF =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;600;700&family=Noto+Kufi+Arabic:wght@500;600;700&display=swap';

/**
 * Print palette — the DESIGN.md §2 tokens as literal colours, because a print
 * document is an about:blank iframe that never sees the app stylesheet.
 */
export const PRINT_COLORS = {
  ink: '#061735',
  muted: '#475569',
  header: '#1e40af',
  headerInk: '#ffffff',
  border: '#cbd5e1',
  zebra: '#f8fafc',
} as const;

export interface PrintCssOptions {
  /** Page direction; alignment follows it (`start`), so English prints mirror. */
  dir?: 'rtl' | 'ltr';
  /**
   * Wide day-by-day grids (31 columns) use a tighter scale. Even then nothing
   * goes below 11px — the per-report sheets used to print at 9–10px.
   */
  dense?: boolean;
  /** Report-specific rules appended after the shared base. */
  extra?: string;
}

/** The one stylesheet every tabular report starts from. */
export function buildPrintCss({ dir = 'rtl', dense = false, extra = '' }: PrintCssOptions = {}): string {
  const body = dense ? 11 : 12;
  const cell = dense ? '3px 4px' : '5px 8px';
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Noto Sans Arabic', system-ui, sans-serif; font-size: ${body}px; direction: ${dir}; color: ${PRINT_COLORS.ink}; background: white; }
    h1, h2 { text-align: center; margin-bottom: 8px; font-size: ${dense ? 14 : 15}px; }
    p.subtitle, p.sub { text-align: center; color: ${PRINT_COLORS.muted}; font-size: ${body}px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: ${PRINT_COLORS.header}; color: ${PRINT_COLORS.headerInk}; padding: ${cell}; text-align: start; font-size: ${body}px; white-space: nowrap; }
    td { padding: ${cell}; border-bottom: 1px solid ${PRINT_COLORS.border}; text-align: start; white-space: nowrap; vertical-align: middle; }
    tr:nth-child(even):not(.grid-row-detail) td, tr.grid-row-even td { background: ${PRINT_COLORS.zebra}; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print-table-export { display: none !important; }
    }
    ${extra}
  `;
}

/** Shared base stylesheet — RTL, Arabic-first, print-colour safe. */
export const BASE_PRINT_CSS = buildPrintCss();

export interface PrintInIframeOptions {
  /** Document title — also what most browsers seed the "Save as PDF" filename with. */
  title: string;
  /**
   * Stylesheet for the print document. Defaults to {@link BASE_PRINT_CSS};
   * pass your own when a document needs a different look, since the iframe
   * inherits nothing from the host page.
   */
  css?: string;
  /** Populates the print document. Runs after title/charset/styles are in place. */
  render: (doc: Document) => void;
  /** Delay before `print()`, giving the iframe a frame to lay content out. */
  printDelayMs?: number;
}

/**
 * Renders content into a hidden iframe and opens the print dialog, then removes
 * the iframe. Returns after scheduling; printing itself is asynchronous.
 */
export function printInIframe({
  title,
  css = BASE_PRINT_CSS,
  render,
  printDelayMs = 200,
}: PrintInIframeOptions): void {
  if (!title || typeof title !== 'string') {
    throw new Error('Title is required');
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    throw new Error('Failed to create print iframe');
  }

  // A freshly appended src-less iframe already holds a parsed, empty about:blank
  // document, so there is nothing to open()/close() — and doing so is actively
  // harmful under jsdom, where it leaves head and body null.
  const root = doc.documentElement ?? doc.appendChild(doc.createElement('html'));
  root.lang = 'ar';
  root.dir = 'rtl';

  const head = doc.head ?? root.appendChild(doc.createElement('head'));
  // `render` writes into doc.body, so make sure there is one to write into.
  if (!doc.body) root.appendChild(doc.createElement('body'));

  const meta = doc.createElement('meta');
  meta.setAttribute('charset', 'UTF-8');
  head.appendChild(meta);

  const titleEl = doc.createElement('title');
  titleEl.textContent = title;
  head.appendChild(titleEl);

  // Ahead of the stylesheet, so a caller's `@import`/`@font-face` still wins if it
  // wants a different face.
  const fontLink = doc.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href = PRINT_FONT_STYLESHEET_HREF;
  head.appendChild(fontLink);

  const style = doc.createElement('style');
  style.textContent = css;
  head.appendChild(style);

  try {
    render(doc);
  } catch (error) {
    // Never leave an orphaned iframe pinned to the host page.
    iframe.remove();
    throw error;
  }

  const contentWindow = iframe.contentWindow;
  if (!contentWindow) {
    iframe.remove();
    return;
  }

  contentWindow.focus();
  setTimeout(() => {
    contentWindow.print();
    // Give the print dialog time to read the document before it is detached.
    setTimeout(() => {
      if (document.body.contains(iframe)) iframe.remove();
    }, 500);
  }, printDelayMs);
}

export interface PrintHtmlTableOptions {
  title: string;
  subtitle?: string;
  lang?: string;
  dir?: 'rtl' | 'ltr';
  /** Overrides {@link BASE_PRINT_CSS} when a table needs its own look. */
  css?: string;
}

/** Prints a clone of a live table, under a heading and optional subtitle. */
export function printHtmlTable(table: HTMLTableElement, options: PrintHtmlTableOptions): void {
  if (!table || !(table instanceof HTMLTableElement)) {
    throw new Error('Invalid table element');
  }
  const { title, subtitle, css, lang, dir } = options;

  printInIframe({
    title,
    css,
    render: (doc) => {
      if (lang) doc.documentElement.lang = lang;
      if (dir) {
        doc.documentElement.dir = dir;
        const directionStyle = doc.createElement('style');
        directionStyle.textContent = `body { direction: ${dir}; } th, td { text-align: ${dir === 'rtl' ? 'right' : 'left'}; }`;
        doc.head.appendChild(directionStyle);
      }
      const h2 = doc.createElement('h2');
      h2.textContent = title;
      doc.body.appendChild(h2);

      if (subtitle) {
        const sub = doc.createElement('p');
        sub.className = 'subtitle';
        sub.textContent = subtitle;
        doc.body.appendChild(sub);
      }

      doc.body.appendChild(table.cloneNode(true));
    },
  });
}

export interface PrintHtmlDocumentOptions {
  title: string;
  /** Body markup. Interpolated values MUST already be escaped — see `escapeHtml`. */
  bodyHtml: string;
  /** Extra head markup (fonts, page rules) appended after the stylesheet. */
  headHtml?: string;
  css?: string;
  printDelayMs?: number;
}

/**
 * Prints a document built as an HTML string.
 *
 * Prefer {@link printHtmlTable} when the content is already a live table — it
 * clones DOM nodes and so cannot inject markup. Reach for this only when the
 * document is assembled as a string, and escape every interpolated value with
 * `escapeHtml` from `@shared/lib/security` first.
 */
export function printHtmlDocument({
  title,
  bodyHtml,
  headHtml,
  css,
  printDelayMs,
}: PrintHtmlDocumentOptions): void {
  printInIframe({
    title,
    css,
    printDelayMs,
    render: (doc) => {
      if (headHtml) doc.head.insertAdjacentHTML('beforeend', headHtml);
      doc.body.innerHTML = bodyHtml;
    },
  });
}
