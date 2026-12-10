import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LetterheadSettingsSection from './LetterheadSettingsSection';

const { getLetterhead, saveLetterhead, uploadLetterheadImage, getLetterheadImageDataUrl } = vi.hoisted(() => ({
  getLetterhead: vi.fn(),
  saveLetterhead: vi.fn(),
  uploadLetterheadImage: vi.fn(),
  getLetterheadImageDataUrl: vi.fn(),
}));

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ enabled: true, userId: 'u1' }) }));
vi.mock('@services/letterheadService', () => ({
  letterheadService: { getLetterhead, saveLetterhead, uploadLetterheadImage, getLetterheadImageDataUrl },
}));
vi.mock('@shared/lib/letterheadImage', async (importOriginal) => ({
  ...await importOriginal<typeof import('@shared/lib/letterheadImage')>(),
  prepareLetterheadImage: async (file: File) => file,
}));

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function renderSection(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LetterheadSettingsSection canEdit={canEdit} />
    </QueryClientProvider>,
  );
}

describe('LetterheadSettingsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLetterhead.mockResolvedValue({
      managerName: 'خالد العتيبي',
      managerTitle: 'المدير العام',
      stampPath: 'stamp-1.png',
      signaturePath: 'signature-1.png',
    });
    getLetterheadImageDataUrl.mockResolvedValue(PNG);
    saveLetterhead.mockResolvedValue(undefined);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('fills the manager fields and shows the saved images', async () => {
    renderSection();
    expect(await screen.findByDisplayValue('خالد العتيبي')).toBeInTheDocument();
    expect(screen.getByDisplayValue('المدير العام')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
  });

  it('disables every input without settings edit permission', async () => {
    renderSection(false);
    expect(await screen.findByDisplayValue('خالد العتيبي')).toBeDisabled();
    expect(screen.getByLabelText('ختم الشركة')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' })).toBeDisabled();
  });

  it('uploads a new stamp and saves its path with the edited name', async () => {
    uploadLetterheadImage.mockResolvedValue('stamp-123.png');
    renderSection();
    const name = await screen.findByDisplayValue('خالد العتيبي');
    fireEvent.change(name, { target: { value: 'سعد القحطاني' } });
    const stamp = new File([new Uint8Array(4)], 'stamp.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('ختم الشركة'), { target: { files: [stamp] } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' }));
    await waitFor(() => expect(saveLetterhead).toHaveBeenCalled());
    expect(uploadLetterheadImage).toHaveBeenCalledWith('stamp', stamp);
    expect(saveLetterhead).toHaveBeenCalledWith({
      managerName: 'سعد القحطاني',
      managerTitle: 'المدير العام',
      stampPath: 'stamp-123.png',
      signaturePath: 'signature-1.png',
    });
  });

  it('clears the signature path when the signature is removed', async () => {
    renderSection();
    await screen.findByDisplayValue('خالد العتيبي');
    fireEvent.click(screen.getByRole('button', { name: 'إزالة توقيع المدير' }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' }));
    await waitFor(() => expect(saveLetterhead).toHaveBeenCalled());
    expect(uploadLetterheadImage).not.toHaveBeenCalled();
    expect(saveLetterhead.mock.calls[0][0].signaturePath).toBeNull();
  });

  it('opens a signature pad which cannot accept a blank drawing', async () => {
    renderSection();
    await screen.findByDisplayValue('خالد العتيبي');
    fireEvent.click(screen.getByRole('button', { name: 'ارسم التوقيع' }));
    expect(await screen.findByRole('dialog', { name: 'ارسم التوقيع' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'استخدام التوقيع' })).toBeDisabled();
  });

  it('does not save when an upload fails', async () => {
    uploadLetterheadImage.mockRejectedValue(new Error('too big'));
    renderSection();
    await screen.findByDisplayValue('خالد العتيبي');
    fireEvent.change(screen.getByLabelText('ختم الشركة'), {
      target: { files: [new File([new Uint8Array(4)], 's.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الخطابات' }));
    await waitFor(() => expect(uploadLetterheadImage).toHaveBeenCalled());
    expect(saveLetterhead).not.toHaveBeenCalled();
  });
});
