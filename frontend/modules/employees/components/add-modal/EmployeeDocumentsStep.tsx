import { Camera, Car, IdCard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import type {
  EmployeeData,
  EmployeeDocUploadState,
  EmployeeDocumentKey,
} from './addEmployee.types';
import { SectionTitle, UploadArea } from './AddEmployeeComponents';
import { ProgressFill } from '@shared/components/ui/progress-indicators';

interface EmployeeDocumentsStepProps {
  employee?: EmployeeData | null;
  uploadState: EmployeeDocUploadState;
  files: Record<EmployeeDocumentKey, File | null>;
  uploadedFilesCount: number;
  totalUploadSlots: number;
  uploadProgressPercentage: number;
  onSelectFile: (key: EmployeeDocumentKey, file: File) => void;
  onRemoveFile: (
    key: EmployeeDocumentKey,
    existingStoragePath?: string | null,
    field?: string,
  ) => void;
}

type EmployeeDocumentPathField =
  | 'personal_photo_url'
  | 'id_photo_url'
  | 'iqama_photo_url'
  | 'license_photo_url';

interface DocumentConfig {
  key: EmployeeDocumentKey;
  labelKey: string;
  icon: typeof Camera;
  pathField: EmployeeDocumentPathField;
}

const DOCUMENTS: readonly DocumentConfig[] = [
  { key: 'personal', labelKey: 'employeeDocumentPersonalPhoto', icon: Camera, pathField: 'personal_photo_url' },
  { key: 'id', labelKey: 'employeeDocumentIdentityOrResidency', icon: IdCard, pathField: 'id_photo_url' },
  { key: 'license', labelKey: 'employeeDocumentLicense', icon: Car, pathField: 'license_photo_url' },
];

export function EmployeeDocumentsStep({
  employee,
  uploadState,
  files,
  uploadedFilesCount,
  totalUploadSlots,
  uploadProgressPercentage,
  onSelectFile,
  onRemoveFile,
}: Readonly<EmployeeDocumentsStepProps>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();

  return (
    <section className="ds-section !shadow-none space-y-4 p-4 sm:p-5" aria-label={t('employeeDocumentsUploadTitle')} dir={isRTL ? 'rtl' : 'ltr'}>
      <div>
        <SectionTitle title={t('employeeDocumentsUploadTitle')} />
      </div>
      <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5 shadow-2xs">
        <div className="mb-2 flex items-center justify-between text-xs font-semibold">
          <span className="text-foreground">{t('employeeDocumentsProgress')}</span>
          <span className="font-mono text-muted-foreground">{uploadedFilesCount}/{totalUploadSlots}</span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted/80"
          role="progressbar"
          aria-label={t('employeeDocumentsProgress')}
          aria-valuemin={0}
          aria-valuemax={totalUploadSlots}
          aria-valuenow={uploadedFilesCount}
        >
          <ProgressFill value={uploadProgressPercentage} className="rounded-full bg-primary" />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {uploadedFilesCount === totalUploadSlots
            ? t('employeeDocumentsAllUploaded')
            : t('employeeDocumentsOptionalHint')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {DOCUMENTS.map(({ key, labelKey, icon: Icon, pathField }) => {
          const label = t(labelKey);
          const existingStoragePath = key === 'id'
            ? (employee?.id_photo_url || employee?.iqama_photo_url)
            : employee?.[pathField];
          return (
            <UploadArea
              key={key}
              inputId={`employee-document-${key}`}
              label={label}
              icon={<Icon size={28} className="text-primary/70" aria-hidden />}
              file={files[key]}
              existingStoragePath={existingStoragePath}
              onFile={(file) => onSelectFile(key, file)}
              onRemove={() => onRemoveFile(
                key,
                existingStoragePath,
                key === 'id' ? (employee?.id_photo_url ? 'id_photo_url' : 'iqama_photo_url') : pathField,
              )}
              status={uploadState[key]?.status}
              errorText={uploadState[key]?.error}
            />
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('employeeDocumentAcceptedFiles')}
      </p>
    </section>
  );
}
