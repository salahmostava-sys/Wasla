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

  it('does not duplicate or skip an employee when the effect re-runs mid-slip', async () => {
    const second: SalaryRow = { ...row, id: 'employee-2', employeeId: 'employee-2', employeeName: 'سالم علي' };
    // Each slip takes 400ms to render, so a re-render lands while the first is in flight.
    vi.mocked(generateSalarySlipBlob).mockImplementation(
      (r: SalaryRow) => new Promise((resolve) => setTimeout(() => resolve(new Blob([r.employeeName])), 400)),
    );
    const zipFiles: Record<string, unknown> = {};
    const zip = {
      file: vi.fn((name: string, content: Blob) => { zipFiles[name] = content; }),
      generateAsync: vi.fn(async () => new Blob(['zip'])),
      files: zipFiles,
    } as unknown as JSZip;
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:zip');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const toast = vi.fn(); // stable, as useToast's is
    const { rerender } = renderHook(({ projectName }: { projectName: string }) => {
      const [batchQueue, setBatchQueue] = useState([row, second]);
      const [batchIndex, setBatchIndex] = useState(0);
      const [batchZip, setBatchZip] = useState<JSZip | null>(zip);
      useBatchPdfExport({
        batchQueue, batchIndex, batchZip, selectedMonth: '2026-09', projectName, template: null,
        setBatchQueue, setBatchIndex, setBatchZip, toast,
      });
    }, { initialProps: { projectName: 'وصلة' } });

    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    // A dependency changes while the first slip is still rendering.
    rerender({ projectName: 'Wasla' });
    // Each state update schedules the next slip, so step the clock until the queue drains.
    for (let step = 0; step < 10; step++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    }

    const names = vi.mocked(zip.file).mock.calls.map(([name]) => name);
    expect(new Set(names)).toEqual(new Set([
      'كشف_راتب_أحمد_محمد_09_2026.pdf',
      'كشف_راتب_سالم_علي_09_2026.pdf',
    ]));
  });
});
