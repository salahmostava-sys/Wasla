import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LETTER_CONTAINER_CLASS } from './buildLetterHTML';
import { generateLetterPdfBlob, letterFileStem, letterPdfFileName } from './letterPdf';

const { addPage, addImage, output, html2canvasMock } = vi.hoisted(() => ({
  addPage: vi.fn(),
  addImage: vi.fn(),
  output: vi.fn(() => new Blob(['%PDF-1.4'], { type: 'application/pdf' })),
  html2canvasMock: vi.fn(),
}));

vi.mock('@modules/salaries/lib/salaryPdfLoaders', () => ({
  loadJsPdf: vi.fn().mockResolvedValue(
    class FakeJsPdf {
      addPage = addPage;
      addImage = addImage;
      output = output;
    },
  ),
}));

vi.mock('html2canvas', () => ({ default: html2canvasMock }));

describe('letterPdf', () => {
  const originalCreateElement = document.createElement.bind(document);
  const drawImage = vi.fn();
  let lastIframe: HTMLIFrameElement | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    lastIframe = null;
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === 'iframe') {
        lastIframe = element as HTMLIFrameElement;
        Object.defineProperty(element, 'srcdoc', {
          set() {
            const container = originalCreateElement('div');
            container.className = LETTER_CONTAINER_CLASS;
            Object.defineProperty(element, 'contentDocument', {
              configurable: true,
              value: { querySelector: (sel: string) => (sel === `.${LETTER_CONTAINER_CLASS}` ? container : null) },
            });
            queueMicrotask(() => (element as HTMLIFrameElement).onload?.(new Event('load')));
          },
        });
      }
      if (tagName === 'canvas') {
        (element as HTMLCanvasElement).getContext = vi.fn(() => ({ drawImage })) as never;
        (element as HTMLCanvasElement).toDataURL = vi.fn(() => 'data:image/jpeg;base64,abc');
      }
      return element;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats readable Arabic PDF filenames with form title, person name, date, and number', () => {
    expect(
      letterPdfFileName({
        title: 'سند لأمر',
        personName: 'عبدالرحمن أحمد',
        date: '2026-12-11',
        letterNumber: '2026/0007',
      }),
    ).toBe('سند لأمر - عبدالرحمن أحمد - 2026-12-11 - 2026-0007.pdf');

    expect(
      letterPdfFileName({
        title: 'سند صرف: عهدة*',
        personName: '  ',
        date: '2026-12-11',
        letterNumber: 'LTR 01/2026',
      }),
    ).toBe('سند صرف عهدة - 2026-12-11 - LTR 01-2026.pdf');

    expect(letterFileStem({ title: 'CON' })).toBe('letter');
    expect(letterPdfFileName({})).toBe('letter.pdf');
  });

  it('slices tall letters across A4 pages, ignores <4px trailing slivers, and removes the sandboxed iframe', async () => {
    // At width 210 (1px/mm), usable page height is 297 - 14 - 12 = 271px.
    // 544px = 271 + 271 + 2px sliver → 2 pages, not 3.
    html2canvasMock.mockResolvedValue({ width: 210, height: 544 });

    const blob = await generateLetterPdfBlob('<div class="letter-page"></div>');

    expect(blob.size).toBeGreaterThan(0);
    expect(lastIframe?.getAttribute('sandbox')).toBe('allow-same-origin');
    expect(addPage).toHaveBeenCalledTimes(1);
    expect(addImage).toHaveBeenCalledTimes(2);
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('rejects a zero-sized canvas without hanging and cleans up the iframe', async () => {
    html2canvasMock.mockResolvedValue({ width: 0, height: 100 });

    await expect(generateLetterPdfBlob('<div class="letter-page"></div>')).rejects.toThrow(
      'The generated letter PDF is empty',
    );
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('preloads parent Alexandria font weights before rasterizing without failing when font loading rejects', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
    html2canvasMock.mockResolvedValue({ width: 210, height: 200 });

    try {
      const blob = await generateLetterPdfBlob('<div class="letter-page"></div>');
      expect(blob.size).toBeGreaterThan(0);
      expect(load).toHaveBeenCalledWith('800 16px Alexandria', 'أبجد ABC 123');
      expect(load).toHaveBeenCalledTimes(4);
    } finally {
      Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });
});
