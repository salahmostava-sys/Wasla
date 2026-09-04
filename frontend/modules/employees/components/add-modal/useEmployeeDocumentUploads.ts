import { useEffect, useMemo, useState } from 'react';
import type {
  EmployeeData,
  EmployeeDocUploadState,
  EmployeeDocumentFiles,
  EmployeeDocumentKey,
  RemovedEmployeeDocument,
} from './addEmployee.types';

const DOCUMENT_KEYS: EmployeeDocumentKey[] = ['personal', 'id', 'license'];

function initialUploadState(employee?: EmployeeData | null): EmployeeDocUploadState {
  const hasIdOrIqama = Boolean(employee?.id_photo_url || employee?.iqama_photo_url);
  return {
    personal: { status: employee?.personal_photo_url ? 'uploaded' : 'idle', error: null },
    id: { status: hasIdOrIqama ? 'uploaded' : 'idle', error: null },
    license: { status: employee?.license_photo_url ? 'uploaded' : 'idle', error: null },
  };
}

const EMPTY_FILES: EmployeeDocumentFiles = {
  personal: null,
  id: null,
  license: null,
};

export function useEmployeeDocumentUploads(employee?: EmployeeData | null) {
  const [files, setFiles] = useState<EmployeeDocumentFiles>(EMPTY_FILES);
  const [removedDocuments, setRemovedDocuments] = useState<RemovedEmployeeDocument[]>([]);
  const [uploadState, setUploadState] = useState<EmployeeDocUploadState>(() => initialUploadState(employee));

  useEffect(() => {
    setFiles(EMPTY_FILES);
    setRemovedDocuments([]);
    setUploadState(initialUploadState(employee));
  }, [employee]);

  const uploadedFilesCount = useMemo(
    () => DOCUMENT_KEYS.filter((key) => uploadState[key].status === 'uploaded').length,
    [uploadState],
  );

  const selectFile = (key: EmployeeDocumentKey, file: File) => {
    setFiles((current) => ({ ...current, [key]: file }));
    setUploadState((current) => ({ ...current, [key]: { status: 'selected', error: null } }));
  };

  const removeFile = (
    key: EmployeeDocumentKey,
    existingStoragePath?: string | null,
    field?: string,
  ) => {
    setFiles((current) => ({ ...current, [key]: null }));
    setUploadState((current) => ({ ...current, [key]: { status: 'idle', error: null } }));
    if (!existingStoragePath && !field) return;

    setRemovedDocuments((current) => {
      const next = [...current];
      if (key === 'id') {
        if (employee?.id_photo_url && !next.some((doc) => doc.field === 'id_photo_url')) {
          next.push({ storagePath: employee.id_photo_url, field: 'id_photo_url' });
        }
        if (employee?.iqama_photo_url && !next.some((doc) => doc.field === 'iqama_photo_url')) {
          next.push({ storagePath: employee.iqama_photo_url, field: 'iqama_photo_url' });
        }
        if (next.length > current.length) return next;
      }
      if (field && existingStoragePath && !next.some((doc) => doc.field === field)) {
        next.push({ storagePath: existingStoragePath, field });
      }
      return next;
    });
  };

  return {
    files,
    removedDocuments,
    uploadState,
    setUploadState,
    uploadedFilesCount,
    uploadProgressPercentage: Math.round((uploadedFilesCount / DOCUMENT_KEYS.length) * 100),
    totalUploadSlots: DOCUMENT_KEYS.length,
    selectFile,
    removeFile,
  };
}
