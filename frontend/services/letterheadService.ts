import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { validateUploadFile } from '@shared/lib/validation';
import { LETTERHEAD_IMAGE_MAX_BYTES, LETTERHEAD_IMAGE_TYPES } from '@shared/lib/letterheadImage';
import { logError } from '@shared/lib/logger';
import type { LetterheadSnapshot } from '@services/types/letters';

/** Private bucket; objects are read through short-lived signed URLs only. */
export const LETTERHEAD_BUCKET = 'company-letterhead';

const SIGNED_URL_TTL_SECONDS = 60;

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const bucket = () => supabase.storage.from(LETTERHEAD_BUCKET);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
    reader.readAsDataURL(blob);
  });
}

export const letterheadService = {
  async getLetterhead(): Promise<LetterheadSnapshot | null> {
    const { data, error } = await supabase
      .from('company_letterhead')
      .select('manager_name, manager_title, stamp_path, signature_path')
      .maybeSingle();
    if (error) throw toServiceError(error, 'letterheadService.getLetterhead');
    if (!data) return null;
    return {
      managerName: data.manager_name,
      managerTitle: data.manager_title,
      stampPath: data.stamp_path,
      signaturePath: data.signature_path,
    };
  },

  async saveLetterhead(value: LetterheadSnapshot): Promise<void> {
    const { error } = await supabase.from('company_letterhead').upsert(
      {
        id: true,
        manager_name: value.managerName.trim(),
        manager_title: value.managerTitle.trim(),
        stamp_path: value.stampPath,
        signature_path: value.signaturePath,
      },
      { onConflict: 'id' },
    );
    if (error) throw toServiceError(error, 'letterheadService.saveLetterhead');
  },

  /**
   * Uploads a stamp or signature to a new, never-reused path and returns it.
   * Old images are kept so letters that froze their paths still print.
   */
  async uploadLetterheadImage(kind: 'stamp' | 'signature', file: File): Promise<string> {
    const validation = validateUploadFile(file, { allowedTypes: LETTERHEAD_IMAGE_TYPES, maxSizeBytes: LETTERHEAD_IMAGE_MAX_BYTES });
    if (!validation.valid) {
      throw toServiceError(new Error('error' in validation ? validation.error : 'Invalid file'), 'letterheadService.uploadLetterheadImage.validation');
    }
    const path = `${kind}-${Date.now()}.${EXTENSION_BY_TYPE[file.type]}`;
    const { error } = await bucket().upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw toServiceError(error, 'letterheadService.uploadLetterheadImage');
    return path;
  },

  /**
   * The image as a `data:` URL for printing and PDF (no expiring links or
   * cross-origin canvas taint in the document). Null when it cannot be loaded,
   * so a letter still prints with an empty slot.
   */
  async getLetterheadImageDataUrl(path: string): Promise<string | null> {
    try {
      const { data, error } = await bucket().createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
      if (error || !data?.signedUrl) return null;
      const response = await fetch(data.signedUrl);
      if (!response.ok) return null;
      return await blobToDataUrl(await response.blob());
    } catch (error) {
      logError('[letterheadService] image load failed', error, { meta: { path } });
      return null;
    }
  },
};
