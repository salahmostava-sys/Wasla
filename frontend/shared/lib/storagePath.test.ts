import { describe, expect, it } from 'vitest';
import {
  buildVerifiedAvatarObjectKey,
  parseVerifiedAvatarObjectKey,
  sanitizeStoragePath,
} from './storagePath';

describe('storagePath utility', () => {
  const validUUID = 'e8b835e0-1c09-4c12-8711-4f9e160e1d09';

  describe('buildVerifiedAvatarObjectKey', () => {
    it('builds a verified avatar key for a valid UUID and supported extension', () => {
      expect(buildVerifiedAvatarObjectKey(validUUID, 'png')).toBe(
        `${validUUID}/avatar.png`
      );
      expect(buildVerifiedAvatarObjectKey(validUUID, 'jpeg')).toBe(
        `${validUUID}/avatar.jpg`
      );
      expect(buildVerifiedAvatarObjectKey(validUUID, 'webp')).toBe(
        `${validUUID}/avatar.webp`
      );
    });

    it('returns null for invalid UUID or unsupported extension', () => {
      expect(buildVerifiedAvatarObjectKey('invalid-uuid', 'png')).toBeNull();
      expect(buildVerifiedAvatarObjectKey(validUUID, 'exe')).toBeNull();
      expect(buildVerifiedAvatarObjectKey(validUUID, 'pdf')).toBeNull();
    });
  });

  describe('parseVerifiedAvatarObjectKey', () => {
    it('parses valid avatar object keys', () => {
      const key = `${validUUID}/avatar.png`;
      expect(parseVerifiedAvatarObjectKey(key)).toBe(key);
    });

    it('rejects invalid, traversed, or malformed keys', () => {
      expect(parseVerifiedAvatarObjectKey('../avatar.png')).toBeNull();
      expect(parseVerifiedAvatarObjectKey(`${validUUID}/malicious.sh`)).toBeNull();
      expect(parseVerifiedAvatarObjectKey('invalid-key')).toBeNull();
    });
  });

  describe('sanitizeStoragePath', () => {
    it('normalizes backslashes and cleans duplicate slashes', () => {
      expect(sanitizeStoragePath('folder\\\\sub//file.png')).toBe(
        'folder/sub/file.png'
      );
    });

    it('rejects path traversal attempts, absolute paths, and URLs', () => {
      expect(sanitizeStoragePath('/absolute/path.png')).toBeNull();
      expect(sanitizeStoragePath('folder/../secret.png')).toBeNull();
      expect(sanitizeStoragePath('http://example.com/file.png')).toBeNull();
      expect(sanitizeStoragePath('   ')).toBeNull();
    });
  });
});
