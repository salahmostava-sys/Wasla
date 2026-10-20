import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type JSZip from 'jszip';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { generateSalarySlipBlob } from '@modules/salaries/lib/generateSalarySlipBlob';
import { useBatchPdfExport } from './useBatchPdfExport';

vi.mock('@modules/salaries/lib/generateSalarySlipBlob', () => ({
  generateSalarySlipBlob: vi.fn(),
}));

vi.mock('@modules/salaries/lib/salaryPdfLoaders', () => ({
  loadJsPdf: vi.fn(async () => class {
    html = vi.fn(async () => undefined);
    output = vi.fn(() => new Blob([]));
  }),
}));

vi.mock('@shared/hooks/useCompanyBranding', () => ({
  useCompanyBranding: () => ({ branding: undefined }),
}));

const row: SalaryRow = {
  id: 'employee-1', dbId: null, dbVersion: null, employeeId: 'employee-1',
  employeeName: 'أحمد محمد', jobTitle: 'مندوب', nationalId: '1234567890',
  city: 'جدة', cityKey: 'jeddah', bankAccount: '', hasIban: false,
  paymentMethod: 'cash', registeredApps: [], platformOrders: {}, platformSalaries: {},
  platformMetrics: {}, incentives: 0, sickAllowance: 0, violations: 0,
  customDeductions: {}, transfer: 0, advanceDeduction: 0, advanceInstallmentIds: [],
  advanceRemaining: 0, externalDeduction: 0, status: 'approved', preferredLanguage: 'ar',
  workDays: 26, fuelCost: 0, kilometers: 0, platformIncome: 0, engineBaseSalary: 3000,
};

describe('useBatchPdfExport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('adds the fully rendered salary slip blob to the ZIP', async () => {
    const renderedPdf = new Blob(['salary-slip'], { type: 'application/pdf' });
    vi.mocked(generateSalarySlipBlob).mockResolvedValue(renderedPdf);
    const zipFiles: Record<string, unknown> = {};
    const zip = {
      file: vi.fn((name: string, content: Blob) => { zipFiles[name] = content; }),
      generateAsync: vi.fn(async () => new Blob(['zip'])),
      files: zipFiles,
    } as unknown as JSZip;

    renderHook(() => {
      const [batchQueue, setBatchQueue] = useState([row]);
      const [batchIndex, setBatchIndex] = useState(0);
      const [batchZip, setBatchZip] = useState<JSZip | null>(zip);
      useBatchPdfExport({
        batchQueue,
        batchIndex,
        batchZip,
        selectedMonth: '2026-09',
        projectName: 'وصلة',
        template: null,
        setBatchQueue,
        setBatchIndex,
        setBatchZip,
        toast: vi.fn(),
      });
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(zip.file).toHaveBeenCalledWith(
      'كشف_راتب_أحمد_محمد_09_2026.pdf',
      renderedPdf,
    );
  });

  it('does not download an empty ZIP when every salary slip fails', async () => {
    vi.mocked(generateSalarySlipBlob).mockRejectedValue(new Error('render failed'));
    const zip = {
      file: vi.fn(),
      generateAsync: vi.fn(async () => new Blob(['zip'])),
      files: {},
    } as unknown as JSZip;
    const toast = vi.fn();

    renderHook(() => {
      const [batchQueue, setBatchQueue] = useState([row]);
      const [batchIndex, setBatchIndex] = useState(0);
      const [batchZip, setBatchZip] = useState<JSZip | null>(zip);
      useBatchPdfExport({
        batchQueue,
        batchIndex,
        batchZip,
        selectedMonth: '2026-09',
        projectName: 'وصلة',
        template: null,
        setBatchQueue,
        setBatchIndex,
        setBatchZip,
        toast,
      });
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(zip.generateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: 'تعذر إنشاء كشوف الرواتب. لم يتم تنزيل ملف ZIP فارغ.',
      variant: 'destructive',
    });
  });
});
