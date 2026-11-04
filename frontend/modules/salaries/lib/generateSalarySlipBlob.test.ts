import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSalarySlipBlob } from './generateSalarySlipBlob';

vi.mock('@modules/salaries/lib/buildBatchSlipHTML', () => ({ buildBatchSlipHTML: () => '<html></html>' }));
vi.mock('@modules/salaries/lib/salaryPdfLoaders', () => ({
  loadJsPdf: async () => class { html() { return Promise.resolve(); } output() { return new Blob(); } },
}));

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

  it('rejects, frees the blob URL and removes the frame when the slip never loads', async () => {
    const pending = generateSalarySlipBlob({} as never, 'May', 'Wasla', undefined, null);
    const assertion = expect(pending).rejects.toThrow(/did not load/u);

    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  });
});
