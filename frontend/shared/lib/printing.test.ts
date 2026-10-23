import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_PRINT_CSS,
  PRINT_FONT_STYLESHEET_HREF,
  printHtmlDocument,
  printHtmlTable,
  printInIframe,
} from '@shared/lib/printing';

// jsdom implements iframes but not window.print(); stub it on every frame that
// gets created so the print path can be exercised end to end.
const printSpy = vi.fn();

const patchFramePrint = () => {
  const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() {
      const win = original?.get?.call(this) as (Window & typeof globalThis) | null;
      if (win && !('__printPatched' in win)) {
        Object.assign(win, { __printPatched: true, print: printSpy });
      }
      return win;
    },
  });
  return () => {
    if (original) Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', original);
  };
};

let restoreFramePrint: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  printSpy.mockClear();
  restoreFramePrint = patchFramePrint();
});

afterEach(() => {
  restoreFramePrint();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const iframes = () => [...document.body.querySelectorAll('iframe')];

const makeTable = () => {
  const table = document.createElement('table');
  table.innerHTML = '<tbody><tr><td>القيمة</td></tr></tbody>';
  return table;
};

describe('printInIframe', () => {
  it('rejects a missing title rather than printing an untitled document', () => {
    expect(() => printInIframe({ title: '', render: () => {} })).toThrow('Title is required');
    expect(iframes()).toHaveLength(0);
  });

  it('builds an RTL Arabic document with the title and base stylesheet', () => {
    printInIframe({ title: 'تقرير', render: () => {} });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.documentElement.dir).toBe('rtl');
    expect(doc.documentElement.lang).toBe('ar');
    expect(doc.title).toBe('تقرير');
    expect(doc.querySelector('meta')?.getAttribute('charset')).toBe('UTF-8');
    expect(doc.querySelector('style')?.textContent).toBe(BASE_PRINT_CSS);
  });

  it('loads the app text-face stylesheet into the frame, which BASE_PRINT_CSS only names', () => {
    // @font-face does not cross documents: without this link the frame knows no family
    // called IBM Plex Sans Arabic and every print silently came out in a system font.
    printInIframe({ title: 'تقرير', render: () => {} });

    const doc = iframes()[0].contentWindow!.document;
    const link = doc.querySelector<HTMLLinkElement>('link[rel="stylesheet"]');
    expect(link?.getAttribute('href')).toBe(PRINT_FONT_STYLESHEET_HREF);
    expect(PRINT_FONT_STYLESHEET_HREF).toContain('family=IBM+Plex+Sans+Arabic');
    expect(BASE_PRINT_CSS).toContain("font-family: 'IBM Plex Sans Arabic'");
  });

  it('loads that stylesheet even when the caller replaces the CSS', () => {
    // Every caller writes its own `font-family: 'IBM Plex Sans Arabic'` and none of them loaded it.
    printInIframe({ title: 'تقرير', css: "body{font-family:'IBM Plex Sans Arabic'}", render: () => {} });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute('href'))
      .toBe(PRINT_FONT_STYLESHEET_HREF);
  });

  it('uses caller CSS instead of the base stylesheet when given', () => {
    printInIframe({ title: 'تقرير', css: 'body{color:red}', render: () => {} });
    expect(iframes()[0].contentWindow!.document.querySelector('style')?.textContent).toBe('body{color:red}');
  });

  it('prints after the layout delay, not synchronously', () => {
    printInIframe({ title: 'تقرير', render: () => {} });
    expect(printSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('honours a custom print delay', () => {
    printInIframe({ title: 'تقرير', render: () => {}, printDelayMs: 500 });

    vi.advanceTimersByTime(200);
    expect(printSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('detaches the iframe once printing has finished', () => {
    printInIframe({ title: 'تقرير', render: () => {} });
    expect(iframes()).toHaveLength(1);

    vi.advanceTimersByTime(200 + 500);
    expect(iframes()).toHaveLength(0);
  });

  it('removes the iframe and rethrows when render fails', () => {
    const boom = new Error('render blew up');
    expect(() => printInIframe({ title: 'تقرير', render: () => { throw boom; } })).toThrow(boom);
    expect(iframes()).toHaveLength(0);
  });

  it('runs render after the head is populated so callers can append to it', () => {
    let titleAtRenderTime: string | undefined;
    printInIframe({
      title: 'تقرير',
      render: (doc) => { titleAtRenderTime = doc.title; },
    });
    expect(titleAtRenderTime).toBe('تقرير');
  });
});

describe('printHtmlTable', () => {
  it('prints an English table with LTR text and cell alignment', () => {
    printHtmlTable(makeTable(), { title: 'Advances report', lang: 'en', dir: 'ltr' });
    const doc = iframes()[0].contentWindow?.document;
    if (!doc) throw new Error('Printing iframe document was not created');
    const cell = doc.querySelector('td');
    if (!cell) throw new Error('Printing iframe table cell was not created');
    expect(doc.documentElement.lang).toBe('en');
    expect(doc.documentElement.dir).toBe('ltr');
    expect(doc.defaultView?.getComputedStyle(doc.body).direction).toBe('ltr');
    expect(doc.defaultView?.getComputedStyle(cell).textAlign).toBe('left');
  });
  it('rejects anything that is not a table element', () => {
    expect(() => printHtmlTable(null as never, { title: 'x' })).toThrow('Invalid table element');
    expect(() => printHtmlTable(document.createElement('div') as never, { title: 'x' }))
      .toThrow('Invalid table element');
  });

  it('clones the table rather than moving it out of the host page', () => {
    const table = makeTable();
    document.body.appendChild(table);

    printHtmlTable(table, { title: 'تقرير' });

    expect(document.body.contains(table)).toBe(true);
    const printed = iframes()[0].contentWindow!.document.querySelector('table');
    expect(printed).not.toBeNull();
    expect(printed).not.toBe(table);
    expect(printed?.textContent).toBe('القيمة');
  });

  it('renders the heading and, when given, the subtitle', () => {
    printHtmlTable(makeTable(), { title: 'تقرير التنبيهات', subtitle: 'المجموع: 3' });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.querySelector('h2')?.textContent).toBe('تقرير التنبيهات');
    expect(doc.querySelector('p.subtitle')?.textContent).toBe('المجموع: 3');
  });

  it('omits the subtitle element when no subtitle is given', () => {
    printHtmlTable(makeTable(), { title: 'تقرير' });
    expect(iframes()[0].contentWindow!.document.querySelector('p.subtitle')).toBeNull();
  });

  it('escapes a title containing markup instead of injecting it', () => {
    printHtmlTable(makeTable(), { title: '<img src=x onerror=alert(1)>' });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.querySelector('img')).toBeNull();
    expect(doc.querySelector('h2')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('printHtmlDocument', () => {
  it('writes the supplied body markup', () => {
    printHtmlDocument({ title: 'كشف', bodyHtml: '<h1>راتب</h1><p>1000</p>' });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.querySelector('h1')?.textContent).toBe('راتب');
    expect(doc.querySelector('p')?.textContent).toBe('1000');
  });

  it('appends head markup after the stylesheet rather than replacing it', () => {
    printHtmlDocument({
      title: 'كشف',
      bodyHtml: '<p>x</p>',
      headHtml: '<style id="extra">@page{size:A4}</style>',
    });

    const doc = iframes()[0].contentWindow!.document;
    expect(doc.querySelector('#extra')).not.toBeNull();
    expect(doc.querySelectorAll('style')).toHaveLength(2);
    expect(doc.querySelectorAll('style')[0].textContent).toBe(BASE_PRINT_CSS);
  });

  it('still prints and cleans up like every other print path', () => {
    printHtmlDocument({ title: 'كشف', bodyHtml: '<p>x</p>' });

    vi.advanceTimersByTime(200);
    expect(printSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(500);
    expect(iframes()).toHaveLength(0);
  });
});
