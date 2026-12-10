import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportLetterheadImage, LETTERHEAD_IMAGE_MAX_BYTES } from './letterheadImage';

function createPixelCanvas(width: number, height: number, pixels: Uint8ClampedArray) {
  const imageData = { width, height, data: pixels } as unknown as ImageData;
  const sourceContext = {
    getImageData: vi.fn(() => imageData),
  } as unknown as CanvasRenderingContext2D;

  return {
    width,
    height,
    getContext: vi.fn(() => sourceContext),
  } as unknown as HTMLCanvasElement;
}

describe('exportLetterheadImage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips near-white paper background and crops tightly around visible ink', async () => {
    // 4x3 image: white paper everywhere except dark ink at (1, 1) and (2, 2).
    const pixels = new Uint8ClampedArray(4 * 3 * 4).fill(255);
    const setDark = (x: number, y: number) => {
      const i = (y * 4 + x) * 4;
      pixels[i] = 20;
      pixels[i + 1] = 25;
      pixels[i + 2] = 30;
      pixels[i + 3] = 255;
    };
    setDark(1, 1);
    setDark(2, 2);

    const putImageData = vi.fn();
    const croppedCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ putImageData })),
      toBlob: vi.fn((cb: (blob: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' }))),
    } as unknown as HTMLCanvasElement;
    vi.spyOn(document, 'createElement').mockReturnValue(croppedCanvas);

    const file = await exportLetterheadImage(createPixelCanvas(4, 3, pixels), 'signature.png');

    expect(croppedCanvas.width).toBe(2);
    expect(croppedCanvas.height).toBe(2);
    expect(putImageData).toHaveBeenCalledWith(expect.anything(), -1, -1);
    // White corner (0, 0) alpha knocked out; ink pixel (1, 1) alpha preserved.
    expect(pixels[3]).toBe(0);
    expect(pixels[(1 * 4 + 1) * 4 + 3]).toBe(255);
    expect(file.name).toBe('signature.png');
    expect(file.type).toBe('image/png');
  });

  it('rejects a blank or zero-sized canvas', async () => {
    const allWhite = new Uint8ClampedArray(2 * 2 * 4).fill(255);
    await expect(exportLetterheadImage(createPixelCanvas(2, 2, allWhite), 'sig.png')).rejects.toThrow('no visible ink');
    await expect(exportLetterheadImage(createPixelCanvas(0, 0, new Uint8ClampedArray(0)), 'sig.png')).rejects.toThrow('no visible ink');
  });

  it('rejects an encoded PNG larger than the 1MB upload cap', async () => {
    const darkPixel = new Uint8ClampedArray([10, 10, 10, 255]);
    const oversized = new Blob([new Uint8Array(LETTERHEAD_IMAGE_MAX_BYTES + 1)], { type: 'image/png' });
    const croppedCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ putImageData: vi.fn() })),
      toBlob: vi.fn((cb: (blob: Blob | null) => void) => cb(oversized)),
    } as unknown as HTMLCanvasElement;
    vi.spyOn(document, 'createElement').mockReturnValue(croppedCanvas);

    await expect(exportLetterheadImage(createPixelCanvas(1, 1, darkPixel), 'stamp.png')).rejects.toThrow('upload size limit');
  });
});
