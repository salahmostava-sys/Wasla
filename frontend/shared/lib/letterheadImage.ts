import { validateUploadFile } from '@shared/lib/validation';

export const LETTERHEAD_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LETTERHEAD_IMAGE_MAX_BYTES = 1_048_576;

function getCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  return context;
}

export async function exportLetterheadImage(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const context = getCanvasContext(canvas);
  const { width, height } = canvas;
  const image = context.getImageData(0, 0, width, height);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      const pixels = image.data;
      const lightestInk = Math.min(pixels[index], pixels[index + 1], pixels[index + 2]);
      if (lightestInk >= 235) pixels[index + 3] = 0;
      if (pixels[index + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error('Image has no visible ink');

  const cropped = document.createElement('canvas');
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  getCanvasContext(cropped).putImageData(image, -left, -top);
  const blob = await new Promise<Blob | null>((resolve) => cropped.toBlob(resolve, 'image/png'));
  if (!blob || blob.size > LETTERHEAD_IMAGE_MAX_BYTES) throw new Error('Image exceeds the upload size limit');
  return new File([blob], name, { type: 'image/png' });
}

export async function prepareLetterheadImage(file: File): Promise<File> {
  const valid = validateUploadFile(file, { allowedTypes: LETTERHEAD_IMAGE_TYPES, maxSizeBytes: LETTERHEAD_IMAGE_MAX_BYTES });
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
