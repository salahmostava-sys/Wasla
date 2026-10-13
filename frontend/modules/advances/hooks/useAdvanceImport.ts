import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { advanceService } from '@services/advanceService';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { readExcelMatrix } from '@shared/lib/xlsx';
import { AdvanceImportError, prepareAdvanceImport, type AdvanceImportEmployee } from '../lib/advanceImport';

const IMPORT_TOAST_OPTIONS = { id: 'advances-import', position: 'bottom-center', duration: 8000 } as const;

function notifyImportResult(count: number, t: TFunction) {
  if (count === 0) {
    toast.error(t('advanceImportAlreadySubmitted'), { ...IMPORT_TOAST_OPTIONS, description: t('advanceImportReviewBeforeRetry') });
  } else {
    toast.success(t('advanceImportSucceeded', { count }), IMPORT_TOAST_OPTIONS);
  }
}

function notifyImportError(error: unknown, submitted: boolean, t: TFunction) {
  if (error instanceof AdvanceImportError) {
    toast.error(t('advanceImportCancelled'), { ...IMPORT_TOAST_OPTIONS, description: t(error.translationKey, { row: error.row }) });
    return;
  }
  logError('[Advances] import failed', error);
  toast.error(t(submitted ? 'advanceImportUnconfirmed' : 'advanceImportReadFailed'), {
    ...IMPORT_TOAST_OPTIONS,
    description: t(submitted ? 'advanceImportReviewBeforeRetry' : 'advanceImportReadHint'),
  });
}

async function refreshAfterImport(refresh: () => unknown, t: TFunction) {
  try { await refresh(); }
  catch (error) {
    logError('[Advances] import refresh failed', error);
    toast.error(t('advanceImportRefreshFailed'), { ...IMPORT_TOAST_OPTIONS, description: t('advanceImportReviewBeforeRetry') });
  }
}

export function useAdvanceImport(employees: AdvanceImportEmployee[], refresh: () => unknown) {
  const { t } = useTranslation();
  const importing = useRef(false);
  // A rejected response may follow a committed write. Never retry it automatically.
  const submittedFiles = useRef(new Set<string>());
  const [isImporting, setIsImporting] = useState(false);

  const handleImportAdvances = useCallback(async (file: File) => {
    if (importing.current) return;
    importing.current = true;
    setIsImporting(true);
    let submitted = false;
    try {
      const bytes = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (submittedFiles.current.has(fingerprint)) {
        toast.error(t('advanceImportAlreadySubmitted'), { ...IMPORT_TOAST_OPTIONS, description: t('advanceImportReviewBeforeRetry') });
        return;
      }
      const rows = prepareAdvanceImport(await readExcelMatrix(bytes), employees);
      submittedFiles.current.add(fingerprint);
      submitted = true;
      const importedCount = await advanceService.importWithInstallments(fingerprint, rows);
      notifyImportResult(importedCount, t);
    } catch (error) {
      notifyImportError(error, submitted, t);
    } finally {
      if (submitted) {
        await refreshAfterImport(refresh, t);
      }
      importing.current = false;
      setIsImporting(false);
    }
  }, [employees, refresh, t]);

  return { handleImportAdvances, isImporting };
}
