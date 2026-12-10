import { validateUploadFile } from '@shared/lib/validation';

export const LETTERHEAD_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LETTERHEAD_IMAGE_MAX_BYTES = 1_048_576;
const LETTERHEAD_RAW_MAX_BYTES = 10 * 1_048_576;
const PAPER_WHITE_THRESHOLD = 235;

interface InkBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function getCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  return context;
}

function stripPaperPixel(pixels: Uint8ClampedArray, index: number): boolean {
  if (pixels[index + 3] === 0) return false;
  const lightestInk = Math.min(pixels[index], pixels[index + 1], pixels[index + 2]);
  if (lightestInk >= PAPER_WHITE_THRESHOLD) {
    pixels[index + 3] = 0;
    return false;
  }
  return true;
}

function cleanPaperAndMeasureInk(image: ImageData): InkBounds | null {
  const { width, height, data: pixels } = image;
  const bounds: InkBounds = { left: width, right: -1, top: height, bottom: -1 };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!stripPaperPixel(pixels, (y * width + x) * 4)) continue;
      bounds.left = Math.min(bounds.left, x);
      bounds.right = Math.max(bounds.right, x);
      bounds.top = Math.min(bounds.top, y);
      bounds.bottom = Math.max(bounds.bottom, y);
    }
  }
  return bounds.right < bounds.left ? null : bounds;
}

export async function exportLetterheadImage(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const { width, height } = canvas;
  if (width <= 0 || height <= 0) throw new Error('Image has no visible ink');
  const context = getCanvasContext(canvas);
  const image = context.getImageData(0, 0, width, height);
  const bounds = cleanPaperAndMeasureInk(image);
  if (!bounds) throw new Error('Image has no visible ink');

  const cropped = document.createElement('canvas');
  cropped.width = bounds.right - bounds.left + 1;
  cropped.height = bounds.bottom - bounds.top + 1;
  getCanvasContext(cropped).putImageData(image, -bounds.left, -bounds.top);
  const blob = await new Promise<Blob | null>((resolve) => cropped.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode letterhead image');
  if (blob.size > LETTERHEAD_IMAGE_MAX_BYTES) throw new Error('Image exceeds the upload size limit');
  return new File([blob], name, { type: 'image/png' });
}

export async function prepareLetterheadImage(file: File): Promise<File> {
  const valid = validateUploadFile(file, { allowedTypes: LETTERHEAD_IMAGE_TYPES, maxSizeBytes: LETTERHEAD_RAW_MAX_BYTES });
  if (!valid.valid) throw new Error(valid.error);
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    getCanvasContext(canvas).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await exportLetterheadImage(canvas, 'letterhead.png');
  } finally {
    bitmap.close();
  }
}
