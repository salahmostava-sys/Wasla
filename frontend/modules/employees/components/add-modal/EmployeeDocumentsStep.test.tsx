import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { LanguageProvider } from '@app/providers/LanguageContext';
import type { EmployeeDocUploadState, EmployeeDocumentFiles } from './addEmployee.types';
import { EmployeeDocumentsStep } from './EmployeeDocumentsStep';

vi.mock('@shared/hooks/useSignedUrl', () => ({
  extractStoragePath: (value?: string | null) => value ?? null,
  useSignedUrl: () => null,
}));

const uploadState: EmployeeDocUploadState = {
  personal: { status: 'idle', error: null },
  id: { status: 'idle', error: null },
  license: { status: 'idle', error: null },
};

const files: EmployeeDocumentFiles = {
  personal: null,
  id: null,
  license: null,
};

const setLanguage = async (language: 'ar' | 'en') => {
  localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, language);
  await i18n.changeLanguage(language);
};

const renderDocumentsStep = () => render(
  <LanguageProvider>
    <EmployeeDocumentsStep
      uploadState={uploadState}
      files={files}
      uploadedFilesCount={0}
      totalUploadSlots={3}
      uploadProgressPercentage={0}
      onSelectFile={vi.fn()}
      onRemoveFile={vi.fn()}
    />
  </LanguageProvider>,
);

describe('EmployeeDocumentsStep', () => {
  beforeEach(async () => {
    await setLanguage('ar');
  });

  afterAll(async () => {
    await setLanguage('ar');
  });

  it('renders 3 document upload slots in a single row with unified identity and residency', () => {
    renderDocumentsStep();

    expect(screen.getByText('صورة الهوية / الإقامة')).toBeInTheDocument();
    expect(screen.queryByText('صورة الإقامة')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^رفع/ })).toHaveLength(3);
  });

  it.each([
    ['ar', 'rtl', ['الصورة الشخصية', 'صورة الهوية / الإقامة', 'صورة الرخصة']],
    ['en', 'ltr', ['Personal photo', 'Identity / Residency document', 'Driver license']],
  ] as const)('renders %s labels with %s direction', async (language, direction, labels) => {
    await setLanguage(language);
    renderDocumentsStep();

    expect(screen.getByRole('region', { name: language === 'ar' ? 'رفع المستندات' : 'Upload documents' }))
      .toHaveAttribute('dir', direction);
    labels.forEach((label) => expect(screen.getByText(label)).toBeInTheDocument());
  });

  it('associates every visible document label with its hidden file input', () => {
    renderDocumentsStep();

    const labels = ['الصورة الشخصية', 'صورة الهوية / الإقامة', 'صورة الرخصة'];
    labels.forEach((labelText) => {
      const label = screen.getByText(labelText);
      const inputId = label.getAttribute('for');

      expect(inputId).toBeTruthy();
      expect(document.getElementById(inputId!)).toHaveAttribute('type', 'file');
    });
  });

  it('removes the unified identity/residency document', () => {
    const onRemoveFile = vi.fn();

    render(
      <LanguageProvider>
        <EmployeeDocumentsStep
          employee={{
            id: 'employee-1',
            name: 'أحمد محمد',
            id_photo_url: 'employee-1/id.jpg',
            iqama_photo_url: 'employee-1/id.jpg',
            status: 'active',
            salary_type: 'shift',
            base_salary: 3000,
          }}
          uploadState={{
            ...uploadState,
            id: { status: 'uploaded', error: null },
          }}
          files={files}
          uploadedFilesCount={1}
          totalUploadSlots={3}
          uploadProgressPercentage={33}
          onSelectFile={vi.fn()}
          onRemoveFile={onRemoveFile}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'حذف صورة الهوية / الإقامة' }));

    expect(onRemoveFile).toHaveBeenCalledTimes(1);
    expect(onRemoveFile).toHaveBeenCalledWith(
      'id',
      'employee-1/id.jpg',
      'id_photo_url',
    );
  });
});
