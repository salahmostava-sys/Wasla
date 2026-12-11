import { supabase } from '@services/supabase/client';
import { sanitizeStoragePath } from '@shared/lib/storagePath';
import { toServiceError } from '@services/serviceError';

const STORAGE_BUCKETS = [
  'advance-attachments',
  'employee-documents',
  'invoice-attachments',
  'vehicle-documents',
  // No client RLS policies exist on this bucket at all — salary slips are
  // privacy-critical. Never call uploadFile/createSignedUrl/etc. against it
  // directly; slips only move through the `salary_slip_*` server actions in
  // `telegramService.ts` (upload, send, delivery log), which authorize on the server.
  'payroll-slips',
] as const;

export type StorageBucket = (typeof STORAGE_BUCKETS)[number];

function assertStorageBucket(bucket: StorageBucket): StorageBucket {
  if (!STORAGE_BUCKETS.includes(bucket)) {
    throw toServiceError(new Error('Invalid storage bucket'), 'storageService.assertStorageBucket');
  }
  return bucket;
}

export const storageService = {
  sanitizePathOrThrow: (path: string) => {
    const safePath = sanitizeStoragePath(path);

    if (!safePath) {
      throw toServiceError(new Error('Invalid storage path'), 'storageService.sanitizePathOrThrow.invalid');
    }

    if (safePath.includes('..') || safePath.startsWith('/') || !/^[A-Za-z0-9/_\-.]+$/.test(safePath)) {
      throw toServiceError(new Error('Unsafe storage path'), 'storageService.sanitizePathOrThrow.unsafe');
    }

    return safePath;
  },

  createSignedUrl: async (bucket: StorageBucket, path: string, expiresInSeconds = 300) => {
    const safeBucket = assertStorageBucket(bucket);
    const safePath = storageService.sanitizePathOrThrow(path);
    const { data, error } = await supabase.storage.from(safeBucket).createSignedUrl(safePath, expiresInSeconds);

    if (error) {
      throw toServiceError(error, 'storageService.createSignedUrl');
    }

    return data.signedUrl;
  },

  createSignedUrls: async (bucket: StorageBucket, paths: string[], expiresInSeconds = 300) => {
    const safeBucket = assertStorageBucket(bucket);
    const safePaths = [...new Set(paths.map(sanitizeStoragePath).filter((path): path is string => path !== null))];
    const urls = new Map<string, string>();
    if (safePaths.length === 0) return urls;

    const { data, error } = await supabase.storage.from(safeBucket).createSignedUrls(safePaths, expiresInSeconds);
    if (error) throw toServiceError(error, 'storageService.createSignedUrls');

    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
    }
    return urls;
  },

  createSignedDownloadUrl: async (bucket: StorageBucket, path: string, expiresInSeconds = 300) => {
    const safeBucket = assertStorageBucket(bucket);
    const safePath = storageService.sanitizePathOrThrow(path);
    const { data, error } = await supabase.storage.from(safeBucket).createSignedUrl(safePath, expiresInSeconds, { download: true });

    if (error) {
      throw toServiceError(error, 'storageService.createSignedDownloadUrl');
    }

    return data.signedUrl;
  },

  /**
   * Deletes one stored object.
   *
   * Callers must run this only *after* the owning database row is committed as deleted.
   * Storage is not transactional, so a failure here leaves an orphaned file — which is
   * recoverable — whereas removing the file first and then failing to delete the row
   * leaves a live record pointing at nothing, which is not.
   */
  removeFile: async (bucket: StorageBucket, path: string) => {
    const safeBucket = assertStorageBucket(bucket);
    const safePath = storageService.sanitizePathOrThrow(path);
    const { error } = await supabase.storage.from(safeBucket).remove([safePath]);

    if (error) {
      throw toServiceError(error, 'storageService.removeFile');
    }
  },

  uploadFile: async (bucket: StorageBucket, path: string, file: File, options?: { upsert?: boolean }) => {
    const safeBucket = assertStorageBucket(bucket);
    const safePath = storageService.sanitizePathOrThrow(path);
    const { data, error } = await supabase.storage.from(safeBucket).upload(safePath, file, {
      cacheControl: '3600',
      upsert: options?.upsert ?? false,
    });

    if (error) {
      throw toServiceError(error, 'storageService.uploadFile');
    }

    return data.path;
  },
};
