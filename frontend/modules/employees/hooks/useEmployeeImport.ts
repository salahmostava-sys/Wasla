import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auditService } from '@services/auditService';
import { getErrorMessage } from '@services/serviceError';
import { processBulkImportRows } from '@modules/employees/types/employee.types';
import type { UploadLiveStats, UploadReport } from '@modules/employees/types/employee.types';

const EMPTY_LIVE_STATS: UploadLiveStats = {
  processedNames: 0,
  totalNames: 0,
  currentName: '',
};

type EmployeeImportToast = (options: {
  title: string;
  description?: string;
  variant?: 'default' | 'destructive';
}) => unknown;

type UseEmployeeImportOptions = Readonly<{
  canEdit: boolean;
  toast: EmployeeImportToast;
  refetchEmployees: () => Promise<unknown>;
  refreshDependentQueries: () => Promise<void>;
}>;

export function useEmployeeImport({
  canEdit,
  toast,
  refetchEmployees,
  refreshDependentQueries,
}: UseEmployeeImportOptions) {
  const { t } = useTranslation();
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadReport, setUploadReport] = useState<UploadReport | null>(null);
  const [uploadLiveStats, setUploadLiveStats] = useState<UploadLiveStats>(EMPTY_LIVE_STATS);

  const clearCompletionTimer = useCallback(() => {
    if (!completionTimerRef.current) return;
    clearTimeout(completionTimerRef.current);
    completionTimerRef.current = null;
  }, []);

  const resetProgress = useCallback(() => {
    clearCompletionTimer();
    setIsUploading(false);
    setUploadProgress(0);
    setUploadLiveStats(EMPTY_LIVE_STATS);
  }, [clearCompletionTimer]);

  useEffect(() => clearCompletionTimer, [clearCompletionTimer]);

  const runImportFile = useCallback(async (file: File) => {
    if (!canEdit) {
      toast({
        title: t('notAllowed'),
        description: t('employeeImportDenied'),
        variant: 'destructive',
      });
      return;
    }

    clearCompletionTimer();
    setIsUploading(true);
    setUploadProgress(0);
    setUploadReport(null);
    setUploadLiveStats(EMPTY_LIVE_STATS);

    try {
      const buffer = await file.arrayBuffer();
      const { report, headerWarnings } = await processBulkImportRows(
        buffer,
        setUploadProgress,
        setUploadLiveStats,
      );
      setUploadReport(report);

      if (report.totalProcessed === 0) {
        toast({
          title: t('processingFailed'),
          description: report.errors[0]?.issue || t('noValidFileData'),
          variant: 'destructive',
        });
        resetProgress();
        return;
      }

      await refetchEmployees();
      if (report.successfulRows > 0) await refreshDependentQueries();
      await auditService.logAdminAction({
        action: 'employees.import_arabic_template',
        table_name: 'employees',
        record_id: null,
        meta: { processed: report.successfulRows, failed: report.failedRows, headerWarnings },
      });

      if (report.successfulRows === 0) {
        const topIssues = report.errors
          .slice(0, 3)
          .map((error) => t('rowIssue', { row: error.rowIndex, issue: error.issue }));
        toast({
          title: t('importFailed'),
          description: topIssues.join(' • ') || t('noRowsImported'),
          variant: 'destructive',
        });
      } else {
        const hasFailures = report.failedRows > 0;
        toast({
          title: hasFailures ? t('processingCompletedWithErrors') : t('processingCompletedSuccessfully'),
          description: hasFailures
            ? t('processingSummaryWithFailures', {
                total: report.totalProcessed,
                success: report.successfulRows,
                failed: report.failedRows,
              })
            : t('processingSummarySuccess', { total: report.totalProcessed }),
          variant: hasFailures ? 'destructive' : undefined,
        });
      }

      setUploadProgress(100);
      completionTimerRef.current = setTimeout(resetProgress, 900);
    } catch (error: unknown) {
      toast({
        title: t('fileProcessingFailed'),
        description: getErrorMessage(error, t('fileProcessingError')),
        variant: 'destructive',
      });
      resetProgress();
    }
  }, [canEdit, clearCompletionTimer, refetchEmployees, refreshDependentQueries, resetProgress, t, toast]);

  return {
    isUploading,
    uploadProgress,
    uploadReport,
    uploadLiveStats,
    setUploadReport,
    runImportFile,
  };
}
