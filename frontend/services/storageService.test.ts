import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

/**
 * storageService talks to `supabase.storage.from(bucket)` rather than the postgrest
 * query builder, so the shared `createQueryBuilder` thenable does not apply here.
 * The keyed-results + `vi.hoisted` + `vi.mock('@services/supabase/client')` shape is
 * the same as advanceService.test.ts / employeeService.test.ts, and the results map is
 * reset through the shared `resetMockTableResults` helper.
 */
const { storageResults, storageFromMock, createSignedUrlMock, createSignedUrlsMock, uploadMock } = vi.hoisted(() => {
  const results: Record<string, MockQueryResult> = {};

  const createSignedUrl = vi.fn(
    (_path: string, _expiresIn: number, _options?: { download?: boolean }) =>
      Promise.resolve(results.createSignedUrl ?? { data: { signedUrl: 'https://cdn.test/signed' }, error: null }),
  );

  const upload = vi.fn((_path: string, _file: unknown, _options?: unknown) =>
    Promise.resolve(results.upload ?? { data: { path: 'stored/by/server.pdf' }, error: null }),
  );
  const createSignedUrls = vi.fn((_paths: string[], _expiresIn: number) =>
    Promise.resolve(results.createSignedUrls ?? { data: [], error: null }),
  );

  return {
    storageResults: results,
    storageFromMock: vi.fn((_bucket: string) => ({ createSignedUrl, createSignedUrls, upload })),
    createSignedUrlMock: createSignedUrl,
    createSignedUrlsMock: createSignedUrls,
    uploadMock: upload,
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    storage: {
      from: storageFromMock,
    },
  },
}));


import { storageService, type StorageBucket } from './storageService';
import { ServiceError } from './serviceError';

const BUCKET: StorageBucket = 'employee-documents';
const badBucket = 'public-bucket' as unknown as StorageBucket;

describe('storageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(storageResults);
  });

  describe('sanitizePathOrThrow', () => {
    it('normalizes backslashes, collapses duplicate slashes and trims', () => {
      expect(storageService.sanitizePathOrThrow('  emp-1\\docs//id.pdf  ')).toBe('emp-1/docs/id.pdf');
    });

    it('returns simple relative paths unchanged', () => {
      expect(storageService.sanitizePathOrThrow('emp-1/id_card-2026.01.pdf')).toBe('emp-1/id_card-2026.01.pdf');
    });

    it('throws a ServiceError for empty or whitespace-only paths', () => {
      expect(() => storageService.sanitizePathOrThrow('')).toThrow(ServiceError);
      expect(() => storageService.sanitizePathOrThrow('   ')).toThrow('Invalid storage path');
    });

    it('rejects traversal, absolute paths and URLs as "Invalid" (the sanitizer nulls them before the unsafe check)', () => {
      // sanitizeStoragePath already returns null for all three, so the second
      // guard in the service ("Unsafe storage path") is never the one that fires.
      expect(() => storageService.sanitizePathOrThrow('emp-1/../secrets/pay.pdf')).toThrow('Invalid storage path');
      expect(() => storageService.sanitizePathOrThrow('/emp-1/id.pdf')).toThrow('Invalid storage path');
      expect(() => storageService.sanitizePathOrThrow('https://evil.test/x.pdf')).toThrow('Invalid storage path');
    });

    it('rejects characters outside the safe path alphabet', () => {
      expect(() => storageService.sanitizePathOrThrow('emp 1/id.pdf')).toThrow('Invalid storage path');
      expect(() => storageService.sanitizePathOrThrow('emp-1/هوية.pdf')).toThrow('Invalid storage path');
      expect(() => storageService.sanitizePathOrThrow('emp-1/id.pdf?x=1')).toThrow('Invalid storage path');
    });

    it('keeps a leading backslash rejected once normalized to a leading slash', () => {
      expect(() => storageService.sanitizePathOrThrow('\\emp-1/id.pdf')).toThrow('Invalid storage path');
    });
  });

  it('signs valid distinct employee photos in one request and keeps partial successes', async () => {
    const first = 'employee-1/photo.jpg';
    const second = 'employee-2/photo.jpg';
    storageResults.createSignedUrls = {
      data: [
        { path: second, error: 'Not found' },
        { path: first, signedUrl: 'https://cdn.test/photo', error: null },
      ],
      error: null,
    };
    const urls = await storageService.createSignedUrls('employee-documents', [first, second, first, '../invalid']);
    expect(createSignedUrlsMock).toHaveBeenCalledExactlyOnceWith([first, second], 300);
    expect([...urls]).toEqual([[first, 'https://cdn.test/photo']]);
  });

  describe('createSignedUrl', () => {
    it('returns the signed url from the response payload', async () => {
      storageResults.createSignedUrl = { data: { signedUrl: 'https://cdn.test/a.pdf?token=abc' }, error: null };

      await expect(storageService.createSignedUrl(BUCKET, 'emp-1/id.pdf')).resolves.toBe(
        'https://cdn.test/a.pdf?token=abc',
      );
      expect(storageFromMock).toHaveBeenCalledWith('employee-documents');
    });

    it('defaults the expiry to 300 seconds and sends no download option', async () => {
      await storageService.createSignedUrl(BUCKET, 'emp-1/id.pdf');
      expect(createSignedUrlMock).toHaveBeenCalledWith('emp-1/id.pdf', 300);
    });

    it('forwards a custom expiry and the sanitized path, not the raw input', async () => {
      await storageService.createSignedUrl(BUCKET, 'emp-1\\\\docs//id.pdf', 60);
      expect(createSignedUrlMock).toHaveBeenCalledWith('emp-1/docs/id.pdf', 60);
    });

    it('throws a ServiceError carrying the supabase message and the original error as cause', async () => {
      const supabaseError = { message: 'Object not found' };
      storageResults.createSignedUrl = { data: null, error: supabaseError };

      const rejection = await storageService.createSignedUrl(BUCKET, 'emp-1/id.pdf').catch((e: unknown) => e);
      expect(rejection).toBeInstanceOf(ServiceError);
      expect((rejection as ServiceError).message).toBe('Object not found');
      expect((rejection as ServiceError).cause).toBe(supabaseError);
    });

    it('falls back to a context-tagged message when the error has no message', async () => {
      storageResults.createSignedUrl = { data: null, error: {} };

      await expect(storageService.createSignedUrl(BUCKET, 'emp-1/id.pdf')).rejects.toThrow(
        'Service failure: storageService.createSignedUrl',
      );
    });

    it('rejects an unknown bucket before touching storage', async () => {
      await expect(storageService.createSignedUrl(badBucket, 'emp-1/id.pdf')).rejects.toThrow('Invalid storage bucket');
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('rejects an unsafe path before touching storage', async () => {
      await expect(storageService.createSignedUrl(BUCKET, '../etc/passwd')).rejects.toThrow('Invalid storage path');
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('validates the bucket before the path', async () => {
      await expect(storageService.createSignedUrl(badBucket, '../etc/passwd')).rejects.toThrow(
        'Invalid storage bucket',
      );
    });
  });

  describe('createSignedDownloadUrl', () => {
    it('requests the url with the download flag set', async () => {
      storageResults.createSignedUrl = { data: { signedUrl: 'https://cdn.test/dl.pdf' }, error: null };

      await expect(storageService.createSignedDownloadUrl('invoice-attachments', 'inv-9/receipt.pdf')).resolves.toBe(
        'https://cdn.test/dl.pdf',
      );
      expect(storageFromMock).toHaveBeenCalledWith('invoice-attachments');
      expect(createSignedUrlMock).toHaveBeenCalledWith('inv-9/receipt.pdf', 300, { download: true });
    });

    it('keeps the download flag when a custom expiry is supplied', async () => {
      await storageService.createSignedDownloadUrl(BUCKET, 'emp-1/id.pdf', 900);
      expect(createSignedUrlMock).toHaveBeenCalledWith('emp-1/id.pdf', 900, { download: true });
    });

    it('throws with its own context when the download url fails without a message', async () => {
      storageResults.createSignedUrl = { data: null, error: {} };

      await expect(storageService.createSignedDownloadUrl(BUCKET, 'emp-1/id.pdf')).rejects.toThrow(
        'Service failure: storageService.createSignedDownloadUrl',
      );
    });

    it('rejects an unknown bucket', async () => {
      await expect(storageService.createSignedDownloadUrl(badBucket, 'emp-1/id.pdf')).rejects.toThrow(
        'Invalid storage bucket',
      );
      expect(createSignedUrlMock).not.toHaveBeenCalled();
    });
  });

  describe('uploadFile', () => {
    const file = new File(['hello'], 'id.pdf', { type: 'application/pdf' });

    it('returns the path reported by storage, not the requested path', async () => {
      storageResults.upload = { data: { path: 'employee-documents/emp-1/id.pdf' }, error: null };

      await expect(storageService.uploadFile(BUCKET, 'emp-1/id.pdf', file)).resolves.toBe(
        'employee-documents/emp-1/id.pdf',
      );
    });

    it('uploads the sanitized path with cacheControl 3600 and upsert disabled by default', async () => {
      await storageService.uploadFile(BUCKET, 'emp-1\\\\docs//id.pdf', file);
      expect(uploadMock).toHaveBeenCalledWith('emp-1/docs/id.pdf', file, {
        cacheControl: '3600',
        upsert: false,
      });
    });

    it('treats an options object without upsert as upsert: false', async () => {
      await storageService.uploadFile(BUCKET, 'emp-1/id.pdf', file, {});
      expect(uploadMock).toHaveBeenCalledWith('emp-1/id.pdf', file, { cacheControl: '3600', upsert: false });
    });

    it('treats an explicit undefined upsert as upsert: false', async () => {
      await storageService.uploadFile(BUCKET, 'emp-1/id.pdf', file, { upsert: undefined });
      expect(uploadMock).toHaveBeenCalledWith('emp-1/id.pdf', file, { cacheControl: '3600', upsert: false });
    });

    it('forwards upsert: true', async () => {
      await storageService.uploadFile('vehicle-documents', 'veh-1/reg.pdf', file, { upsert: true });
      expect(storageFromMock).toHaveBeenCalledWith('vehicle-documents');
      expect(uploadMock).toHaveBeenCalledWith('veh-1/reg.pdf', file, { cacheControl: '3600', upsert: true });
    });

    it('throws a ServiceError with the storage message when the upload fails', async () => {
      storageResults.upload = { data: null, error: { message: 'The resource already exists' } };

      await expect(storageService.uploadFile(BUCKET, 'emp-1/id.pdf', file)).rejects.toThrow(
        'The resource already exists',
      );
    });

    it('maps a permission failure to the shared Arabic service message', async () => {
      storageResults.upload = { data: null, error: { message: 'permission denied for bucket' } };

      await expect(storageService.uploadFile(BUCKET, 'emp-1/id.pdf', file)).rejects.toThrow(
        'عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.',
      );
    });

    it('rejects an unknown bucket and an unsafe path without uploading', async () => {
      await expect(storageService.uploadFile(badBucket, 'emp-1/id.pdf', file)).rejects.toThrow(
        'Invalid storage bucket',
      );
      await expect(storageService.uploadFile(BUCKET, 'emp-1/../../root.pdf', file)).rejects.toThrow(
        'Invalid storage path',
      );
      expect(uploadMock).not.toHaveBeenCalled();
    });
  });
});
