import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSalaryPrint, type UseSalaryPrintParams } from './useSalaryPrint';

vi.mock('@shared/hooks/useCompanyBranding', () => ({
  useCompanyBranding: () => ({ branding: undefined }),
}));

vi.mock('@modules/salaries/lib/salaryPrintTemplate', () => ({
  buildSalaryTablePrintHtml: () => '<!DOCTYPE html><html><head></head><body><p>salaries</p></body></html>',
}));

function buildParams(): UseSalaryPrintParams {
  return {
    filtered: [{ id: 'r1' }] as never,
    computeRow: (() => ({})) as never,
    selectedMonth: '2026-05',
    platforms: [],
    platformColors: {},
    projectName: 'Wasla',
    toast: { success: vi.fn() } as never,
    setSalaryActionLoading: vi.fn(),
    setBatchQueue: vi.fn(),
    setBatchIndex: vi.fn(),
    setBatchZip: vi.fn(),
    setBatchMonth: vi.fn(),
  };
}

describe('useSalaryPrint handlePrintTable', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.querySelectorAll('iframe').forEach((frame) => frame.remove());
  });

  it('prints through a hidden iframe, so a popup blocker cannot make it a silent no-op', () => {
    const openSpy = vi.spyOn(globalThis, 'open').mockReturnValue(null);
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    const { result } = renderHook(() => useSalaryPrint(buildParams()));

    result.current.handlePrintTable();

    expect(openSpy).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });
});
