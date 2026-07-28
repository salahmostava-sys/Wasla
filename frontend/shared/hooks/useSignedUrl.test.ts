import { describe, expect, it } from 'vitest';
import { extractStoragePath } from './useSignedUrl';

describe('useSignedUrl extractStoragePath utility', () => {
  it('returns null for null, undefined, or empty inputs', () => {
    expect(extractStoragePath(null)).toBeNull();
    expect(extractStoragePath(undefined)).toBeNull();
    expect(extractStoragePath('')).toBeNull();
  });

  it('returns direct relative storage path if not an http URL', () => {
    expect(extractStoragePath('avatars/user-1.png')).toBe('avatars/user-1.png');
  });

  it('extracts path from public Supabase URL', () => {
    const url = 'https://abc.supabase.co/storage/v1/object/public/documents/file.pdf';
    expect(extractStoragePath(url)).toBe('file.pdf');
  });
});
