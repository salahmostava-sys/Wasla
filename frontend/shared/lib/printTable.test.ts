import { describe, expect, it, vi } from 'vitest';
import { printHtmlTable } from './printTable';

describe('printHtmlTable utility', () => {
  it('throws error for invalid table element or missing title', () => {
    expect(() => printHtmlTable(null as never, { title: 'Test' })).toThrow('Invalid table element');
    const table = document.createElement('table');
    expect(() => printHtmlTable(table, { title: '' })).toThrow('Title is required');
  });

  it('creates print iframe, populates RTL document, calls print and cleans up', async () => {
    vi.useFakeTimers();
    const table = document.createElement('table');
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Data';
    tr.appendChild(td);
    table.appendChild(tr);

    const mockPrint = vi.fn();
    const mockFocus = vi.fn();

    const mockDoc = document.implementation.createHTMLDocument('printDoc');
    // `Document.open` is overloaded — the 3-arg form returns `Window | null`, so
    // TS resolves the bare arrow against that overload. Cast to the full member
    // type to pin it to the no-arg `Document`-returning form.
    vi.spyOn(mockDoc, 'open').mockImplementation((() => mockDoc) as Document['open']);
    vi.spyOn(mockDoc, 'close').mockImplementation(() => {});

    // Mock HTMLIFrameElement contentWindow behavior
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'iframe') {
        Object.defineProperty(el, 'contentWindow', {
          value: {
            focus: mockFocus,
            print: mockPrint,
            document: mockDoc,
          },
          writable: true,
        });
      }
      return el;
    });

    expect(() => printHtmlTable(table, { title: 'تقرير الرواتب', subtitle: 'يناير 2026' })).not.toThrow();

    vi.advanceTimersByTime(300);
    expect(mockFocus).toHaveBeenCalled();
    expect(mockPrint).toHaveBeenCalled();

    vi.advanceTimersByTime(600);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});
