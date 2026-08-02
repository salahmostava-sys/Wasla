import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { bucketResults, storageFromMock, uploadMock, getPublicUrlMock } = vi.hoisted(() => {
  const bucketResultsLocal: Record<string, MockQueryResult> = {};
  const uploadMockLocal = vi.fn((bucket: string, path: string, _file: unknown, _options: unknown) =>
    Promise.resolve(bucketResultsLocal[bucket] ?? { data: { path, fullPath: `${bucket}/${path}` }, error: null }),
  );
  const getPublicUrlMockLocal = vi.fn((bucket: string, path: string) => ({
    data: { publicUrl: `https://cdn.test/${bucket}/${path}` },
  }));
  return {
    bucketResults: bucketResultsLocal,
    uploadMock: uploadMockLocal,
    getPublicUrlMock: getPublicUrlMockLocal,
    storageFromMock: vi.fn((bucket: string) => ({
      upload: (path: string, file: unknown, options: unknown) => uploadMockLocal(bucket, path, file, options),
      getPublicUrl: (path: string) => getPublicUrlMockLocal(bucket, path),
    })),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    storage: {
      from: storageFromMock,
    },
  },
}));

vi.mock('@shared/lib/logger', () => ({
  logError: vi.fn(),
}));

vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
}));

import { ServiceError } from '@services/serviceError';
import {
  getAvatarPublicUrlFromBucket,
  getAvatarPublicUrlOrThrow,
  uploadAvatarToAvatarsBucket,
  uploadProfileAvatar,
} from './avatarStorage';

const USER_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function makeFile(name: string, type: string, sizeBytes = 8): File {
  return new File([new Uint8Array(sizeBytes)], name, { type });
}

async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the promise to reject');
    },
    (error: unknown) => error,
  );
}

describe('avatarStorage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(bucketResults);
  });

  describe('uploadAvatarToAvatarsBucket', () => {
    it('uploads to the avatars bucket under the verified {uuid}/avatar.{ext} key with upsert', async () => {
      const file = makeFile('anything.png', 'image/png');

      const result = await uploadAvatarToAvatarsBucket(USER_ID, file, 'png');

      expect(storageFromMock).toHaveBeenCalledWith('avatars');
      expect(uploadMock).toHaveBeenCalledWith('avatars', `${USER_ID}/avatar.png`, file, { upsert: true });
      expect(result).toEqual({
        data: { path: `${USER_ID}/avatar.png`, fullPath: `avatars/${USER_ID}/avatar.png` },
        error: null,
      });
    });

    it('canonicalises the extension: jpeg becomes jpg and case is folded', async () => {
      await uploadAvatarToAvatarsBucket(USER_ID, makeFile('a.jpg', 'image/jpeg'), 'jpeg');
      await uploadAvatarToAvatarsBucket(USER_ID, makeFile('a.png', 'image/png'), 'PNG');

      expect(uploadMock.mock.calls.map((call) => call[1])).toEqual([
        `${USER_ID}/avatar.jpg`,
        `${USER_ID}/avatar.png`,
      ]);
    });

    it('keeps the uploaded key byte-identical to the caller uuid casing', async () => {
      const upper = USER_ID.toUpperCase();

      await uploadAvatarToAvatarsBucket(upper, makeFile('a.png', 'image/png'), 'png');

      expect(uploadMock).toHaveBeenCalledWith('avatars', `${upper}/avatar.png`, expect.anything(), {
        upsert: true,
      });
    });

    it('returns the supabase error result untouched instead of throwing', async () => {
      bucketResults.avatars = { data: null, error: { message: 'quota exceeded' } };

      const result = await uploadAvatarToAvatarsBucket(USER_ID, makeFile('a.png', 'image/png'), 'png');

      expect(result).toEqual({ data: null, error: { message: 'quota exceeded' } });
    });

    it('throws synchronously for user ids that try to escape the uuid folder', () => {
      const file = makeFile('a.png', 'image/png');
      const hostileIds = [
        '',
        '..',
        `${USER_ID}/..`,
        `../${USER_ID}`,
        `${USER_ID}\\other`,
        `https://evil.test/${USER_ID}`,
      ];

      for (const hostile of hostileIds) {
        expect(() => uploadAvatarToAvatarsBucket(hostile, file, 'png')).toThrow('INVALID_AVATAR_OBJECT_KEY');
      }
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('throws synchronously for extensions that are unsafe or not allow-listed', () => {
      const file = makeFile('a.png', 'image/png');

      expect(() => uploadAvatarToAvatarsBucket(USER_ID, file, '')).toThrow('INVALID_AVATAR_OBJECT_KEY');
      expect(() => uploadAvatarToAvatarsBucket(USER_ID, file, '../png')).toThrow('INVALID_AVATAR_OBJECT_KEY');
      expect(() => uploadAvatarToAvatarsBucket(USER_ID, file, 'svg')).toThrow('INVALID_AVATAR_OBJECT_KEY');
      expect(() => uploadAvatarToAvatarsBucket(USER_ID, file, 'php')).toThrow('INVALID_AVATAR_OBJECT_KEY');
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('throws synchronously when the user id is slash-free but not a uuid', () => {
      expect(() => uploadAvatarToAvatarsBucket('user-1', makeFile('a.png', 'image/png'), 'png')).toThrow(
        'INVALID_AVATAR_OBJECT_KEY',
      );
      expect(storageFromMock).not.toHaveBeenCalled();
    });
  });

  describe('uploadProfileAvatar', () => {
    it('returns only the data half of the upload result', async () => {
      bucketResults.avatars = { data: { path: `${USER_ID}/avatar.png`, id: 'obj-1' }, error: null };

      const data = await uploadProfileAvatar(USER_ID, makeFile('me.png', 'image/png'));

      expect(data).toEqual({ path: `${USER_ID}/avatar.png`, id: 'obj-1' });
    });

    it('prefers the allow-listed filename extension over the MIME type', async () => {
      await uploadProfileAvatar(USER_ID, makeFile('me.webp', 'image/png'));

      expect(uploadMock).toHaveBeenCalledWith(
        'avatars',
        `${USER_ID}/avatar.webp`,
        expect.anything(),
        { upsert: true },
      );
    });

    it('normalises an uppercase .JPEG filename to the jpg key', async () => {
      await uploadProfileAvatar(USER_ID, makeFile('ME.JPEG', 'image/jpeg'));

      expect(uploadMock.mock.calls[0]?.[1]).toBe(`${USER_ID}/avatar.jpg`);
    });

    it('falls back to the MIME type when the filename extension is not allow-listed', async () => {
      await uploadProfileAvatar(USER_ID, makeFile('payload.svg', 'image/webp'));
      await uploadProfileAvatar(USER_ID, makeFile('no-extension-here', 'image/png'));

      expect(uploadMock.mock.calls.map((call) => call[1])).toEqual([
        `${USER_ID}/avatar.webp`,
        `${USER_ID}/avatar.png`,
      ]);
    });

    it('trusts a .gif filename even though the file is really a png', async () => {
      await uploadProfileAvatar(USER_ID, makeFile('me.gif', 'image/png'));

      expect(uploadMock.mock.calls[0]?.[1]).toBe(`${USER_ID}/avatar.gif`);
    });

    it('rejects a MIME type outside jpeg/png/webp before touching storage', async () => {
      const error = await captureRejection(uploadProfileAvatar(USER_ID, makeFile('me.gif', 'image/gif')));

      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).message).toBe('غير مسموح بهذا النوع');
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('accepts a file of exactly 5MB and rejects one byte more', async () => {
      await uploadProfileAvatar(USER_ID, makeFile('me.png', 'image/png', MAX_UPLOAD_BYTES));
      expect(uploadMock).toHaveBeenCalledTimes(1);

      const error = await captureRejection(
        uploadProfileAvatar(USER_ID, makeFile('me.png', 'image/png', MAX_UPLOAD_BYTES + 1)),
      );

      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).message).toBe('الملف كبير جدًا');
      expect(uploadMock).toHaveBeenCalledTimes(1);
    });

    it('wraps a supabase storage error as a ServiceError carrying its message', async () => {
      const storageError = { message: 'new row violates row-level security policy' };
      bucketResults.avatars = { data: null, error: storageError };

      const error = await captureRejection(uploadProfileAvatar(USER_ID, makeFile('me.png', 'image/png')));

      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).message).toBe('new row violates row-level security policy');
      expect((error as ServiceError).cause).toBe(storageError);
    });

    it('throws when the upload reports neither data nor error', async () => {
      bucketResults.avatars = { data: null, error: null };

      const error = await captureRejection(uploadProfileAvatar(USER_ID, makeFile('me.png', 'image/png')));

      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).message).toBe('Upload returned no data');
    });

    it('leaks the raw INVALID_AVATAR_OBJECT_KEY error for a bad user id instead of the translated path error', async () => {
      const error = await captureRejection(uploadProfileAvatar('user-1', makeFile('me.png', 'image/png')));

      // The `.catch()` in uploadProfileAvatar is attached to the *return value* of
      // uploadAvatarToAvatarsBucket, which throws synchronously — so it never runs and
      // 'مسار التخزين غير صالح' is unreachable.
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ServiceError);
      expect((error as Error).message).toBe('INVALID_AVATAR_OBJECT_KEY');
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('leaks the raw error for a traversal user id too', async () => {
      const error = await captureRejection(
        uploadProfileAvatar(`${USER_ID}/../admin`, makeFile('me.png', 'image/png')),
      );

      expect(error).not.toBeInstanceOf(ServiceError);
      expect((error as Error).message).toBe('INVALID_AVATAR_OBJECT_KEY');
    });
  });

  describe('getAvatarPublicUrlFromBucket', () => {
    it('resolves the public url for a well-formed key', () => {
      const url = getAvatarPublicUrlFromBucket(`${USER_ID}/avatar.png`);

      expect(getPublicUrlMock).toHaveBeenCalledWith('avatars', `${USER_ID}/avatar.png`);
      expect(url).toBe(`https://cdn.test/avatars/${USER_ID}/avatar.png`);
    });

    it('normalises backslashes, duplicate slashes and surrounding whitespace before querying storage', () => {
      expect(getAvatarPublicUrlFromBucket(`  ${USER_ID}\\avatar.png  `)).toBe(
        `https://cdn.test/avatars/${USER_ID}/avatar.png`,
      );
      expect(getAvatarPublicUrlFromBucket(`${USER_ID}//avatar.png`)).toBe(
        `https://cdn.test/avatars/${USER_ID}/avatar.png`,
      );
      expect(getPublicUrlMock.mock.calls.map((call) => call[1])).toEqual([
        `${USER_ID}/avatar.png`,
        `${USER_ID}/avatar.png`,
      ]);
    });

    it('preserves the original casing of an accepted key', () => {
      const url = getAvatarPublicUrlFromBucket(`${USER_ID}/AVATAR.PNG`);

      expect(getPublicUrlMock).toHaveBeenCalledWith('avatars', `${USER_ID}/AVATAR.PNG`);
      expect(url).toBe(`https://cdn.test/avatars/${USER_ID}/AVATAR.PNG`);
    });

    it('returns null without calling storage for keys outside the avatar shape', () => {
      const rejected = [
        '',
        '   ',
        USER_ID,
        `${USER_ID}/`,
        `/${USER_ID}/avatar.png`,
        `${USER_ID}/../avatar.png`,
        `${USER_ID}/nested/avatar.png`,
        `${USER_ID}/profile.png`,
        `${USER_ID}/avatar.svg`,
        `${USER_ID}/avatar.png?download=1`,
        'not-a-uuid/avatar.png',
        `https://evil.test/${USER_ID}/avatar.png`,
      ];

      for (const key of rejected) {
        expect(getAvatarPublicUrlFromBucket(key)).toBeNull();
      }
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('returns whatever the client reports, including an empty publicUrl', () => {
      getPublicUrlMock.mockReturnValueOnce({ data: { publicUrl: '' } });

      expect(getAvatarPublicUrlFromBucket(`${USER_ID}/avatar.webp`)).toBe('');
    });
  });

  describe('getAvatarPublicUrlOrThrow', () => {
    it('returns the resolved url', () => {
      expect(getAvatarPublicUrlOrThrow(`${USER_ID}/avatar.gif`)).toBe(
        `https://cdn.test/avatars/${USER_ID}/avatar.gif`,
      );
    });

    it('throws a ServiceError for a key the parser rejects', () => {
      let caught: unknown;
      try {
        getAvatarPublicUrlOrThrow('../avatar.png');
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ServiceError);
      expect((caught as ServiceError).message).toBe('مسار التخزين غير صالح');
    });

    it('reports an empty publicUrl as an invalid path even though the key was valid', () => {
      getPublicUrlMock.mockReturnValueOnce({ data: { publicUrl: '' } });

      expect(() => getAvatarPublicUrlOrThrow(`${USER_ID}/avatar.png`)).toThrow('مسار التخزين غير صالح');
    });
  });
});
