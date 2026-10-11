import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { server } from './mocks/server';
import { ADVANCE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import { toast } from '@shared/components/ui/sonner';
import { createWorkbook } from '@shared/lib/xlsx';
import { useAdvanceTable } from '@modules/advances/hooks/useAdvanceTable';

const employees = [
  { id: 'rider-1', name: 'Fixture Rider', national_id: 'DEMO-001' },
  { id: 'rider-2', name: 'Second Rider', national_id: 'DEMO-002' },
];
const validRow = ['Fixture Rider', 'DEMO-001', 100, 25, '2026-10-01', '2026-11'];

async function spreadsheet(rows: unknown[][], headers: unknown[] = ADVANCE_IO_COLUMNS.map(c => c.label)) {
  const workbook = await createWorkbook();
  const sheet = workbook.addWorksheet('Fixture');
  [headers, ...rows].forEach(row => sheet.addRow(row));
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer()).buffer;
  return fileFromBytes(bytes);
}

function fileFromBytes(bytes: ArrayBuffer, name = 'advances.xlsx') {
  const file = new File([bytes], name);
  // jsdom's File lacks arrayBuffer; keep the real workbook bytes at this I/O boundary.
  Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(bytes) });
  return file;
}

function renderTable(refresh = vi.fn<() => void | Promise<unknown>>()) {
  return { refresh, ...renderHook(() => useAdvanceTable({
    advances: [], employees, search: '', statusFilter: 'all', showWrittenOff: false,
    filters: {}, refetchAdvancesData: refresh, deleteEmployeeAdvancesId: null,
    setDeleteEmployeeAdvancesId: vi.fn(), setDeletingEmployeeAdvances: vi.fn(),
  })) };
}

describe('advance spreadsheet import safety', () => {
  let writes: unknown[];
  let resources: string[];

  async function recordRequest(request: Request) {
    resources.push(new URL(request.url).searchParams.get('path') ?? '');
    const body = await request.json();
    const rows = Array.isArray(body) ? body : body.p_rows;
    writes.push(rows);
    return rows.length;
  }

  beforeEach(async () => {
    await i18n.changeLanguage('en');
    vi.restoreAllMocks();
    vi.spyOn(toast, 'success').mockReturnValue('notification');
    vi.spyOn(toast, 'error').mockReturnValue('notification');
    writes = [];
    resources = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      return HttpResponse.json(await recordRequest(request));
    }));
  });

  it.each(['ar', 'en'])('saves all validated rows in one request and reports the count in %s', async lang => {
    await i18n.changeLanguage(lang);
    const file = await spreadsheet([validRow, ['Second Rider', 'DEMO-002', 60, '', '', '']]);
    const { result, refresh } = renderTable();
    await act(() => result.current.handleImportAdvances(file));
    expect(writes).toEqual([[
      { employee_id: 'rider-1', amount: 100, monthly_amount: 25, total_installments: 4,
        disbursement_date: '2026-10-01', first_deduction_month: '2026-11', status: 'active' },
      expect.objectContaining({ employee_id: 'rider-2', amount: 60, monthly_amount: 60, total_installments: 1 }),
    ]]);
    expect(toast.success).toHaveBeenCalledWith(lang === 'en' ? 'Imported 2 advances' : 'تم استيراد 2 سلفة', expect.any(Object));
    expect(refresh).toHaveBeenCalledOnce();
    expect(resources).toEqual(['/rest/v1/rpc/import_advances_with_installments']);
  });

  it.each([
    ['invalid amount', ['Second Rider', 'DEMO-002', '60oops', 10, '', '']],
    ['zero amount', ['Second Rider', 'DEMO-002', 0, 10, '', '']],
    ['excess amount precision', ['Second Rider', 'DEMO-002', 0.001, 10, '', '']],
    ['invalid installment', ['Second Rider', 'DEMO-002', 60, -10, '', '']],
    ['unknown ID with a valid name', ['Fixture Rider', 'UNKNOWN', 60, 10, '', '']],
    ['conflicting name and ID', ['Fixture Rider', 'DEMO-002', 60, 10, '', '']],
    ['unknown rider', ['Unknown Rider', '', 60, 10, '', '']],
    ['invalid date', ['Second Rider', 'DEMO-002', 60, 10, '2026-02-30', '']],
    ['invalid month', ['Second Rider', 'DEMO-002', 60, 10, '', '2026-13']],
  ])('rejects the whole file before any writes for %s in a later row', async (_scenario, invalidRow) => {
    const { result } = renderTable();
    const file = await spreadsheet([validRow, invalidRow]);
    await act(() => result.current.handleImportAdvances(file));
    expect(writes).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('Import cancelled', expect.objectContaining({ description: expect.stringContaining('3') }));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('keeps the promise pending and blocks another import while the save is in flight', async () => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    server.use(http.post('*/api/data', async ({ request }) => {
      const count = await recordRequest(request);
      await pending;
      return HttpResponse.json(count);
    }));
    const file = await spreadsheet([validRow]);
    const { result } = renderTable();
    let finished = false;
    let importing!: Promise<void>;
    act(() => { importing = Promise.resolve(result.current.handleImportAdvances(file)).then(() => { finished = true; }); });
    try {
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(finished).toBe(false);
      expect(result.current.isImporting).toBe(true);
      await act(() => result.current.handleImportAdvances(file));
      expect(writes).toHaveLength(1);
    } finally {
      release();
      await act(() => importing);
    }
    expect(result.current.isImporting).toBe(false);
  });

  it.each([201, 500])('blocks the same file contents after a save attempt (HTTP %i), even if renamed', async status => {
    server.use(http.post('*/api/data', async ({ request }) => {
      const count = await recordRequest(request);
      return status === 201 ? HttpResponse.json(count) : HttpResponse.json({ message: 'fixture unavailable' }, { status });
    }));
    const file = await spreadsheet([validRow]);
    const { result, refresh } = renderTable();
    await act(() => result.current.handleImportAdvances(file));
    if (status === 500) {
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Unable to confirm import', expect.objectContaining({ description: expect.stringContaining('Check the advances list') }));
      expect(refresh).toHaveBeenCalledOnce();
    }
    const renamed = fileFromBytes(await file.arrayBuffer(), 'renamed.xlsx');
    await act(() => result.current.handleImportAdvances(renamed));
    expect(writes).toHaveLength(1);
    expect(toast.error).toHaveBeenLastCalledWith('This file has already been submitted', expect.any(Object));
  });

  it('reports unreadable and mismatched files without writes, then allows a corrected file', async () => {
    const { result } = renderTable();
    await act(() => result.current.handleImportAdvances(fileFromBytes(new Uint8Array([1, 2, 3]).buffer)));
    expect(toast.error).toHaveBeenCalledWith('Unable to read the spreadsheet', expect.any(Object));
    const badHeaders = await spreadsheet([validRow], ['wrong']);
    await act(() => result.current.handleImportAdvances(badHeaders));
    expect(writes).toEqual([]);
    expect(toast.error).toHaveBeenLastCalledWith('Import cancelled', expect.objectContaining({ description: expect.stringContaining('template') }));
    const corrected = await spreadsheet([validRow]);
    await act(() => result.current.handleImportAdvances(corrected));
    expect(writes).toHaveLength(1);
  });

  it('accepts Excel date cells and blank rows without changing the dates or creating empty advances', async () => {
    const file = await spreadsheet([[], ['Fixture Rider', 'DEMO-001', 100, 25,
      new Date('2026-10-01T00:00:00Z'), new Date('2026-11-01T00:00:00Z')]]);
    const { result } = renderTable();
    await act(() => result.current.handleImportAdvances(file));
    expect(writes).toEqual([[expect.objectContaining({ disbursement_date: '2026-10-01', first_deduction_month: '2026-11' })]]);
  });

  it.each([[0.07, 0.01, 7], [0.28, 0.01, 28], [0.29, 0.1, 3]])(
    'imports %s SAR at %s per month as %i installments without a phantom extra installment',
    async (amount, monthly, installments) => {
      const file = await spreadsheet([['Fixture Rider', 'DEMO-001', amount, monthly, '', '']]);
      const { result } = renderTable();
      await act(() => result.current.handleImportAdvances(file));
      expect(writes).toEqual([[expect.objectContaining({ amount, monthly_amount: monthly, total_installments: installments })]]);
    },
  );

  it('keeps an acknowledged save distinct from a failed list refresh and still blocks resubmission', async () => {
    const refresh = vi.fn<() => Promise<unknown>>().mockRejectedValue(new Error('fixture refresh failed'));
    const { result } = renderTable(refresh);
    const file = await spreadsheet([validRow]);
    await act(() => result.current.handleImportAdvances(file));
    expect(toast.success).toHaveBeenCalledWith('Imported 1 advance', expect.any(Object));
    expect(toast.error).toHaveBeenCalledWith('Unable to refresh the list after the import attempt', expect.any(Object));
    expect(result.current.isImporting).toBe(false);
    await act(() => result.current.handleImportAdvances(file));
    expect(writes).toHaveLength(1);
  });

  it('reports a database-confirmed duplicate after the page is remounted without claiming another import', async () => {
    const fingerprints = new Set<string>();
    server.use(http.post('*/api/data', async ({ request }) => {
      const body = await request.json() as { p_fingerprint: string; p_rows: unknown[] };
      if (fingerprints.has(body.p_fingerprint)) return HttpResponse.json(0);
      fingerprints.add(body.p_fingerprint);
      return HttpResponse.json(body.p_rows.length);
    }));
    const file = await spreadsheet([validRow]);
    const first = renderTable();
    await act(() => first.result.current.handleImportAdvances(file));
    expect(toast.success).toHaveBeenCalledOnce();
    first.unmount();
    const second = renderTable();
    await act(() => second.result.current.handleImportAdvances(file));
    expect(toast.success).toHaveBeenCalledOnce();
    expect(toast.error).toHaveBeenLastCalledWith('This file has already been submitted', expect.any(Object));
    expect(second.refresh).toHaveBeenCalledOnce();
  });
});
