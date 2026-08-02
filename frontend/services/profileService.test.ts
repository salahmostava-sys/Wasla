import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const {
  tableResults,
  fromMock,
  storageFromMock,
  uploadMock,
  getPublicUrlMock,
  updatePasswordMock,
} = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const uploadMockLocal = vi.fn();
  const getPublicUrlMockLocal = vi.fn();
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
    storageFromMock: vi.fn(() => ({ upload: uploadMockLocal, getPublicUrl: getPublicUrlMockLocal })),
    uploadMock: uploadMockLocal,
    getPublicUrlMock: getPublicUrlMockLocal,
    updatePasswordMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    storage: { from: storageFromMock },
  },
}));

vi.mock('@services/authService', () => ({
  authService: { updatePassword: updatePasswordMock },
}));

import { profileService } from './profileService';
import { ServiceError } from './serviceError';

const USER_ID = '11111111-2222-3333-4444-555555555555';

const pngFile = (name = 'avatar.png', type = 'image/png') => new File(['x'], name, { type });

describe('profileService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    uploadMock.mockResolvedValue({ data: { path: `${USER_ID}/avatar.png` }, error: null });
    getPublicUrlMock.mockReturnValue({ data: { publicUrl: 'https://cdn.test/avatar.png' } });
    updatePasswordMock.mockResolvedValue(undefined);
  });

  describe('getProfile', () => {
    it('returns the name/avatar row from the profiles table', async () => {
      tableResults.profiles = { data: { name: 'أحمد', avatar_url: `${USER_ID}/avatar.png` }, error: null };

      const result = await profileService.getProfile(USER_ID);

      expect(result).toEqual({ name: 'أحمد', avatar_url: `${USER_ID}/avatar.png` });
      expect(fromMock).toHaveBeenCalledWith('profiles');
    });

    it('returns null (does not throw) when the row is absent and no error is reported', async () => {
      tableResults.profiles = { data: null, error: null };

      await expect(profileService.getProfile(USER_ID)).resolves.toBeNull();
    });

    it('throws a ServiceError that keeps the supabase message and the original error as cause', async () => {
      const supabaseError = { message: 'row not found', code: 'PGRST116' };
      tableResults.profiles = { data: null, error: supabaseError };

      const thrown = await profileService.getProfile(USER_ID).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('row not found');
      expect((thrown as ServiceError).cause).toBe(supabaseError);
    });

    it('falls back to the getProfile context string when the error carries no message', async () => {
      tableResults.profiles = { data: null, error: { code: '42501' } };

      await expect(profileService.getProfile(USER_ID)).rejects.toThrow(
        'Service failure: profileService.getProfile',
      );
    });

    it('replaces a raw postgres permission failure with the Arabic user-facing message', async () => {
      tableResults.profiles = {
        data: null,
        error: { message: 'permission denied for table profiles' },
      };

      await expect(profileService.getProfile(USER_ID)).rejects.toThrow(
        'عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.',
      );
    });
  });

  describe('getProfileName', () => {
    it('returns the name-only row', async () => {
      tableResults.profiles = { data: { name: 'سارة' }, error: null };

      await expect(profileService.getProfileName(USER_ID)).resolves.toEqual({ name: 'سارة' });
    });

    it('returns null when maybeSingle matches no row', async () => {
      tableResults.profiles = { data: null, error: null };

      await expect(profileService.getProfileName(USER_ID)).resolves.toBeNull();
    });

    it('throws with the getProfileName context when supabase fails without a message', async () => {
      tableResults.profiles = { data: null, error: { code: '500' } };

      await expect(profileService.getProfileName(USER_ID)).rejects.toThrow(
        'Service failure: profileService.getProfileName',
      );
    });
  });

  describe('updateProfile', () => {
    it('resolves with undefined when the update succeeds', async () => {
      tableResults.profiles = { data: [{ id: USER_ID }], error: null };

      await expect(
        profileService.updateProfile(USER_ID, { name: 'خالد', avatar_url: `${USER_ID}/avatar.png` }),
      ).resolves.toBeUndefined();
      expect(fromMock).toHaveBeenCalledWith('profiles');
    });

    it('throws a ServiceError carrying the update failure message', async () => {
      tableResults.profiles = { data: null, error: { message: 'update rejected' } };

      const thrown = await profileService
        .updateProfile(USER_ID, { name: 'خالد', avatar_url: '' })
        .catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('update rejected');
    });

    it('throws with the updateProfile context when the failure has no message', async () => {
      tableResults.profiles = { data: null, error: { code: '23505' } };

      await expect(
        profileService.updateProfile(USER_ID, { name: 'خالد', avatar_url: '' }),
      ).rejects.toThrow('Service failure: profileService.updateProfile');
    });
  });

  describe('updatePassword', () => {
    it('delegates to authService and discards whatever it returns', async () => {
      updatePasswordMock.mockResolvedValue({ user: { id: USER_ID } });

      await expect(profileService.updatePassword('new-secret')).resolves.toBeUndefined();
      expect(updatePasswordMock).toHaveBeenCalledWith('new-secret');
    });

    it('propagates the auth failure unchanged instead of wrapping it', async () => {
      const authError = new Error('Password should be at least 6 characters');
      updatePasswordMock.mockRejectedValue(authError);

      const thrown = await profileService.updatePassword('123').catch((e: unknown) => e);

      expect(thrown).toBe(authError);
      expect(thrown).not.toBeInstanceOf(ServiceError);
    });
  });

  describe('uploadAvatar', () => {
    it('uploads to the verified {uuid}/avatar.{ext} key and returns the storage data', async () => {
      const result = await profileService.uploadAvatar(USER_ID, pngFile());

      expect(storageFromMock).toHaveBeenCalledWith('avatars');
      expect(uploadMock).toHaveBeenCalledWith(`${USER_ID}/avatar.png`, expect.any(File), {
        upsert: true,
      });
      expect(result).toEqual({ path: `${USER_ID}/avatar.png` });
    });

    it('normalises a .jpeg filename to a .jpg object key', async () => {
      await profileService.uploadAvatar(USER_ID, pngFile('holiday.JPEG', 'image/jpeg'));

      expect(uploadMock).toHaveBeenCalledWith(`${USER_ID}/avatar.jpg`, expect.any(File), {
        upsert: true,
      });
    });

    it('derives the extension from the MIME type when the filename has none', async () => {
      await profileService.uploadAvatar(USER_ID, pngFile('screenshot', 'image/webp'));

      expect(uploadMock).toHaveBeenCalledWith(`${USER_ID}/avatar.webp`, expect.any(File), {
        upsert: true,
      });
    });

    it('lets the filename extension win over the MIME type', async () => {
      await profileService.uploadAvatar(USER_ID, pngFile('sneaky.gif', 'image/png'));

      expect(uploadMock).toHaveBeenCalledWith(`${USER_ID}/avatar.gif`, expect.any(File), {
        upsert: true,
      });
    });

    it('rejects a disallowed MIME type before touching storage', async () => {
      const thrown = await profileService
        .uploadAvatar(USER_ID, pngFile('anim.gif', 'image/gif'))
        .catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('غير مسموح بهذا النوع');
      expect(uploadMock).not.toHaveBeenCalled();
    });

    it('accepts a file exactly on the 5MB limit but rejects one byte more', async () => {
      const maxBytes = 5 * 1024 * 1024;
      const atLimit = new File([new Uint8Array(maxBytes)], 'big.png', { type: 'image/png' });
      await expect(profileService.uploadAvatar(USER_ID, atLimit)).resolves.toEqual({
        path: `${USER_ID}/avatar.png`,
      });

      const overLimit = new File([new Uint8Array(maxBytes + 1)], 'big.png', { type: 'image/png' });
      await expect(profileService.uploadAvatar(USER_ID, overLimit)).rejects.toThrow('الملف كبير جدًا');
      expect(uploadMock).toHaveBeenCalledTimes(1);
    });

    it('surfaces the raw INVALID_AVATAR_OBJECT_KEY error for a non-UUID user id', async () => {
      // The guard throws synchronously from uploadAvatarToAvatarsBucket, so the
      // `.catch()` that is meant to translate it into 'مسار التخزين غير صالح'
      // never runs. Asserting the behaviour that actually reaches callers.
      const thrown = await profileService.uploadAvatar('admin', pngFile()).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown).not.toBeInstanceOf(ServiceError);
      expect((thrown as Error).message).toBe('INVALID_AVATAR_OBJECT_KEY');
      expect(uploadMock).not.toHaveBeenCalled();
    });

    it('rejects a user id that tries to escape its storage folder', async () => {
      await expect(profileService.uploadAvatar(`${USER_ID}/../other`, pngFile())).rejects.toThrow(
        'INVALID_AVATAR_OBJECT_KEY',
      );
      expect(uploadMock).not.toHaveBeenCalled();
    });

    it('wraps a storage error returned by supabase', async () => {
      uploadMock.mockResolvedValue({ data: null, error: { message: 'bucket quota exceeded' } });

      const thrown = await profileService.uploadAvatar(USER_ID, pngFile()).catch((e: unknown) => e);

      expect(thrown).toBeInstanceOf(ServiceError);
      expect((thrown as ServiceError).message).toBe('bucket quota exceeded');
    });

    it('throws when the upload reports success but returns no data', async () => {
      uploadMock.mockResolvedValue({ data: null, error: null });

      await expect(profileService.uploadAvatar(USER_ID, pngFile())).rejects.toThrow(
        'Upload returned no data',
      );
    });
  });

  describe('getAvatarPublicUrl', () => {
    it('returns the public URL for a well-formed avatar key', () => {
      expect(profileService.getAvatarPublicUrl(`${USER_ID}/avatar.png`)).toBe(
        'https://cdn.test/avatar.png',
      );
      expect(getPublicUrlMock).toHaveBeenCalledWith(`${USER_ID}/avatar.png`);
    });

    it('normalises backslashes and duplicate slashes before resolving', () => {
      profileService.getAvatarPublicUrl(`  ${USER_ID}\\\\avatar.webp  `);

      expect(getPublicUrlMock).toHaveBeenCalledWith(`${USER_ID}/avatar.webp`);
    });

    it('throws for a traversal path', () => {
      expect(() => profileService.getAvatarPublicUrl('../../secrets/avatar.png')).toThrow(
        'مسار التخزين غير صالح',
      );
      expect(getPublicUrlMock).not.toHaveBeenCalled();
    });

    it('throws when the basename is not the fixed avatar object', () => {
      expect(() => profileService.getAvatarPublicUrl(`${USER_ID}/profile.png`)).toThrow(
        'مسار التخزين غير صالح',
      );
    });

    it('throws when the folder segment is not a UUID', () => {
      expect(() => profileService.getAvatarPublicUrl('public/avatar.png')).toThrow(
        'مسار التخزين غير صالح',
      );
    });

    it('throws when supabase returns an empty public URL for a valid key', () => {
      getPublicUrlMock.mockReturnValue({ data: { publicUrl: '' } });

      expect(() => profileService.getAvatarPublicUrl(`${USER_ID}/avatar.png`)).toThrow(
        'مسار التخزين غير صالح',
      );
    });
  });
});
