import { Camera, Car, FileText, IdCard } from 'lucide-react';
import type {
  EmployeeData,
  EmployeeDocUploadState,
  EmployeeDocumentKey,
} from './addEmployee.types';
import { SectionTitle, UploadArea } from './AddEmployeeComponents';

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

const DOCUMENTS = [
  { key: 'personal', label: 'الصورة الشخصية', icon: Camera, pathField: 'personal_photo_url' },
  { key: 'id', label: 'صورة الهوية', icon: IdCard, pathField: 'id_photo_url' },
  { key: 'iqama', label: 'صورة الإقامة', icon: FileText, pathField: 'iqama_photo_url' },
  { key: 'license', label: 'صورة الرخصة', icon: Car, pathField: 'license_photo_url' },
] as const;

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
  return (
    <section className="space-y-5" aria-labelledby="employee-documents-step-heading">
      <div id="employee-documents-step-heading">
        <SectionTitle title="── رفع المستندات ──" />
      </div>
      <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground">تقدم رفع المستندات</span>
          <span className="font-mono text-muted-foreground">{uploadedFilesCount}/{totalUploadSlots}</span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="تقدم رفع المستندات"
          aria-valuemin={0}
          aria-valuemax={totalUploadSlots}
          aria-valuenow={uploadedFilesCount}
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${uploadProgressPercentage}%` }}
          />
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {uploadedFilesCount === totalUploadSlots
            ? 'تم رفع كل المستندات بنجاح.'
            : 'يمكنك رفع المستندات الآن أو لاحقاً.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {DOCUMENTS.map(({ key, label, icon: Icon, pathField }) => {
          const existingStoragePath = employee?.[pathField];
          return (
            <UploadArea
              key={key}
              label={label}
              icon={<Icon size={28} aria-hidden />}
              file={files[key]}
              existingStoragePath={existingStoragePath}
              onFile={(file) => onSelectFile(key, file)}
              onRemove={() => onRemoveFile(key, existingStoragePath, pathField)}
              status={uploadState[key].status}
              errorText={uploadState[key].error}
            />
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        الملفات المقبولة: JPG, PNG, WEBP, PDF — الحجم الأقصى: 5MB لكل ملف
      </p>
    </section>
  );
}
