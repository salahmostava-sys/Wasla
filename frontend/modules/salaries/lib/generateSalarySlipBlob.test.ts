import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSalarySlipBlob } from './generateSalarySlipBlob';

const { SLIP_HTML } = vi.hoisted(() => ({
  SLIP_HTML: '<html><body><div class="slip-container">slip</div></body></html>',
}));

vi.mock('@modules/salaries/lib/buildBatchSlipHTML', () => ({ buildBatchSlipHTML: () => SLIP_HTML }));
vi.mock('@modules/salaries/lib/salaryPdfLoaders', () => ({
  // A plain constructor returning a stub, so `new JsPdf(...)` works without a class
  // whose methods ignore `this`.
  loadJsPdf: () => Promise.resolve(function FakeJsPdf() {
    return { html: () => Promise.resolve(), output: () => new Blob(['%PDF']) };
  }),
}));

function slipFrame(): HTMLIFrameElement {
  const frame = document.querySelector('iframe');
  if (!frame) throw new Error('no slip frame');
  return frame;
}

describe('generateSalarySlipBlob', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.querySelectorAll('iframe').forEach((frame) => frame.remove());
  });

  // The CSP's `frame-src 'none'` blocks a frame navigating to a blob: URL, so the
  // slip must be rendered from srcdoc or no slip is ever produced.
  it('renders the slip from srcdoc, never from a frame URL', async () => {
    const pending = generateSalarySlipBlob({} as never, 'May', 'Wasla', undefined, null);
    await vi.waitFor(() => expect(slipFrame().srcdoc).toBe(SLIP_HTML));

    const frame = slipFrame();
    expect(frame.getAttribute('src')).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    frame.contentDocument?.body.replaceChildren();
    frame.contentDocument?.body.insertAdjacentHTML('beforeend', '<div class="slip-container">slip</div>');
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(200);

    await expect(pending).resolves.toBeInstanceOf(Blob);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });

  it('rejects and removes the frame when the slip never loads', async () => {
    const pending = generateSalarySlipBlob({} as never, 'May', 'Wasla', undefined, null);
    const assertion = expect(pending).rejects.toThrow(/did not load/u);

    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;

    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });
});
