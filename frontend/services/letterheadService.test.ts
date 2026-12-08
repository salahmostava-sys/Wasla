import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, uploadMock, createSignedUrlMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  uploadMock: vi.fn(),
  createSignedUrlMock: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    storage: { from: vi.fn().mockReturnValue({ upload: uploadMock, createSignedUrl: createSignedUrlMock }) },
  },
}));

import { letterheadService } from './letterheadService';

function file(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe('letterheadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('maps the letterhead row to a snapshot', async () => {
    const q = {
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { manager_name: 'خالد', manager_title: 'المدير العام', stamp_path: 'stamp-1.png', signature_path: null },
        error: null,
      }),
    };
    fromMock.mockReturnValue(q);
    await expect(letterheadService.getLetterhead()).resolves.toEqual({
      managerName: 'خالد',
      managerTitle: 'المدير العام',
      stampPath: 'stamp-1.png',
      signaturePath: null,
    });
  });

  it('returns null when no letterhead row exists', async () => {
    fromMock.mockReturnValue({ select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
    await expect(letterheadService.getLetterhead()).resolves.toBeNull();
  });

  it('upserts the single letterhead row', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    fromMock.mockReturnValue({ upsert });
    await letterheadService.saveLetterhead({ managerName: ' خالد ', managerTitle: 'مدير', stampPath: 's.png', signaturePath: null });
    expect(upsert).toHaveBeenCalledWith(
      { id: true, manager_name: 'خالد', manager_title: 'مدير', stamp_path: 's.png', signature_path: null },
      { onConflict: 'id' },
    );
  });

  it('uploads to a new versioned path and never upserts over an old image', async () => {
    uploadMock.mockResolvedValue({ data: { path: 'x' }, error: null });
    const path = await letterheadService.uploadLetterheadImage('stamp', file('stamp.PNG', 'image/png'));
    expect(path).toMatch(/^stamp-\d+\.png$/);
    expect(uploadMock).toHaveBeenCalledWith(path, expect.any(File), { upsert: false, contentType: 'image/png' });
  });

  it('rejects an SVG upload', async () => {
    await expect(letterheadService.uploadLetterheadImage('signature', file('s.svg', 'image/svg+xml'))).rejects.toBeTruthy();
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('rejects an image over 1 MB', async () => {
    await expect(letterheadService.uploadLetterheadImage('stamp', file('s.png', 'image/png', 1_048_577))).rejects.toBeTruthy();
  });

  it('loads an image as a data URL', async () => {
    createSignedUrlMock.mockResolvedValue({ data: { signedUrl: 'https://x.test/s.png?token=1' }, error: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob([new Uint8Array([1, 2])], { type: 'image/png' })) }));
    await expect(letterheadService.getLetterheadImageDataUrl('stamp-1.png')).resolves.toMatch(/^data:image\/png;base64,/);
  });

  it('returns null when the signed URL cannot be created', async () => {
    createSignedUrlMock.mockResolvedValue({ data: null, error: { message: 'not found' } });
    await expect(letterheadService.getLetterheadImageDataUrl('stamp-1.png')).resolves.toBeNull();
  });

  it('returns null when the image download fails', async () => {
    createSignedUrlMock.mockResolvedValue({ data: { signedUrl: 'https://x.test/s.png' }, error: null });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    await expect(letterheadService.getLetterheadImageDataUrl('stamp-1.png')).resolves.toBeNull();
  });
});
