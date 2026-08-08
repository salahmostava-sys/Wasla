import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEmployeeImport } from './useEmployeeImport';

const importMocks = vi.hoisted(() => ({
  processBulkImportRows: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@modules/employees/types/employee.types', () => ({
  processBulkImportRows: importMocks.processBulkImportRows,
}));

vi.mock('@services/auditService', () => ({
  auditService: { logAdminAction: importMocks.logAdminAction },
}));

describe('useEmployeeImport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    importMocks.processBulkImportRows.mockReset();
    importMocks.logAdminAction.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('orchestrates successful import refreshes and clears transient progress', async () => {
    const report = {
      totalProcessed: 1,
      successfulRows: 1,
      failedRows: 0,
      errors: [],
    };
    importMocks.processBulkImportRows.mockResolvedValue({ report, headerWarnings: [] });
    const refetchEmployees = vi.fn().mockResolvedValue(undefined);
    const refreshDependentQueries = vi.fn().mockResolvedValue(undefined);
    const toast = vi.fn();
    const file = new File(['employee workbook'], 'employees.xlsx');

    const { result } = renderHook(() => useEmployeeImport({
      canEdit: true,
      toast,
      refetchEmployees,
      refreshDependentQueries,
    }));

    await act(async () => {
      await result.current.runImportFile(file);
    });

    expect(refetchEmployees).toHaveBeenCalledOnce();
    expect(refreshDependentQueries).toHaveBeenCalledOnce();
    expect(importMocks.logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'employees.import_arabic_template',
      meta: expect.objectContaining({ processed: 1, failed: 0 }),
    }));
    expect(result.current.uploadReport).toEqual(report);
    expect(result.current.uploadProgress).toBe(100);
    expect(result.current.isUploading).toBe(true);

    act(() => vi.advanceTimersByTime(900));

    expect(result.current.uploadProgress).toBe(0);
    expect(result.current.isUploading).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'processingCompletedSuccessfully',
    }));
  });
});
