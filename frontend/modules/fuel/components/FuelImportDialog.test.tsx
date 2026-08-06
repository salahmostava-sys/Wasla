import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadXlsx } from '@shared/lib/xlsx';
import { FuelImportDialog } from './FuelImportDialog';
import type { Employee } from '@modules/fuel/types/fuel.types';
import type { VehicleAssignmentHistoryRow } from '@modules/fuel/lib/fuelSpreadsheetImport';

const DAY_ARR = [1, 2, 3];

const employees: Employee[] = [
  { id: 'e1', name: 'Ahmed Ali', vehicle: { plate_number: 'ABC 123', type: 'motorcycle' } },
  { id: 'e2', name: 'Sara', vehicle: { plate_number: 'XYZ 999', type: 'motorcycle' } },
];

/** e1 holds ABC 123 for the whole test month, open-ended. */
const defaultAssignmentHistory: VehicleAssignmentHistoryRow[] = [
  { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-01-01', end_date: null },
];

async function makeFuelImportFile(rows: (string | number)[][]): Promise<File> {
  const XLSX = await loadXlsx();
  const header = ['اسم المندوب', 'رقم اللوحة', ...DAY_ARR.map((d) => `اليوم ${d}`)];
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'sheet1');
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([buffer], 'import.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function renderDialog(overrides: Partial<Parameters<typeof FuelImportDialog>[0]> = {}) {
  const bulkUpsertDailyMileage = vi.fn().mockResolvedValue({ saved: 1, failed: [] });
  const onImported = vi.fn();
  const onOpenChange = vi.fn();

  render(
    <FuelImportDialog
      open
      onOpenChange={onOpenChange}
      metric="fuel"
      dayArr={DAY_ARR}
      year={2026}
      month={7}
      employees={employees}
      templateEmployees={employees}
      dailyRows={[]}
      assignmentHistory={defaultAssignmentHistory}
      bulkUpsertDailyMileage={bulkUpsertDailyMileage}
      onImported={onImported}
      {...overrides}
    />,
  );

  return { bulkUpsertDailyMileage, onImported, onOpenChange };
}

async function uploadFile(rows: (string | number)[][]) {
  const file = await makeFuelImportFile(rows);
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await fireEvent.change(input, { target: { files: [file] } });
}

describe('FuelImportDialog', () => {
  it('imports a plate-resolved row with no review needed when everything matches', async () => {
    const { bulkUpsertDailyMileage, onImported } = renderDialog();

    await uploadFile([['', 'ABC 123', 10, '', '']]);

    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    expect(bulkUpsertDailyMileage.mock.calls[0][0]).toEqual([
      { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
    ]);
    await waitFor(() => expect(onImported).toHaveBeenCalled());
  });

  it('shows an unresolved plate as a reviewable issue instead of silently dropping it', async () => {
    renderDialog();

    await uploadFile([['', 'NOT-A-PLATE', 10, '', '']]);

    expect(await screen.findByText('بعض الأسطر بها مشكلة')).toBeInTheDocument();
    expect(screen.getByText(/NOT-A-PLATE/)).toBeInTheDocument();
  });

  it('imports the remaining valid rows after the user acknowledges the issues', async () => {
    const { bulkUpsertDailyMileage } = renderDialog();

    await uploadFile([
      ['', 'ABC 123', 10, '', ''],       // valid
      ['', 'NOT-A-PLATE', 10, '', ''],   // bad plate, excluded
    ]);

    const continueButton = await screen.findByRole('button', { name: 'الاستمرار واستيراد باقي الملف' });
    fireEvent.click(continueButton);

    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    expect(bulkUpsertDailyMileage.mock.calls[0][0]).toEqual([
      { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
    ]);
  });

  it('imports nothing when the user cancels out of the issues review', async () => {
    const { bulkUpsertDailyMileage } = renderDialog();

    await uploadFile([['', 'NOT-A-PLATE', 10, '', '']]);
    await screen.findByText('بعض الأسطر بها مشكلة');

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(bulkUpsertDailyMileage).not.toHaveBeenCalled();
  });

  it('surfaces a numeric-value error the same way as a plate error, instead of discarding it silently', async () => {
    renderDialog();

    await uploadFile([['', 'ABC 123', 'not-a-number', '', '']]);

    expect(await screen.findByText('بعض الأسطر بها مشكلة')).toBeInTheDocument();
    expect(screen.getByText(/قيمة غير صحيحة/)).toBeInTheDocument();
  });

  it('keeps the upload button disabled until the import actually finishes, not just until parsing finishes', async () => {
    let resolveUpload!: (v: { saved: number; failed: never[] }) => void;
    const bulkUpsertDailyMileage = vi.fn(() => new Promise((resolve) => { resolveUpload = resolve; }));
    renderDialog({ bulkUpsertDailyMileage: bulkUpsertDailyMileage as never });

    await uploadFile([['', 'ABC 123', 10, '', '']]);

    // Regression: the upload call is in flight (not yet resolved) but the
    // button must still read busy, not have already reset as if nothing were
    // happening — otherwise a second click could fire a second upload while
    // the first is still running.
    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'جاري المعالجة...' })).toBeDisabled();

    resolveUpload({ saved: 1, failed: [] });
    await waitFor(() => expect(screen.getByRole('button', { name: 'اختيار ملف ورفعه' })).not.toBeDisabled());
  });

  it('resolves a plate over a mismatched name in the same row', async () => {
    const { bulkUpsertDailyMileage } = renderDialog();

    // Name column says Sara, but the plate belongs to Ahmed's motorcycle.
    await uploadFile([['Sara', 'ABC 123', 10, '', '']]);

    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    expect(bulkUpsertDailyMileage.mock.calls[0][0][0].employee_id).toBe('e1');
  });

  it('attributes different days of the same plate row to different riders when the vehicle changed hands mid-month', async () => {
    const { bulkUpsertDailyMileage } = renderDialog({
      assignmentHistory: [
        { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-01' },
        { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-02', end_date: null },
      ],
    });

    await uploadFile([['', 'ABC 123', 10, 20, '']]);

    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    const rows = bulkUpsertDailyMileage.mock.calls[0][0];
    expect(rows).toEqual(
      expect.arrayContaining([
        { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
        { employee_id: 'e2', date: '2026-07-02', km_total: 0, fuel_cost: 20, notes: null },
      ]),
    );
  });

  it('lists the correctly-resolved rows alongside the problem rows so nothing is hidden', async () => {
    renderDialog();

    await uploadFile([
      ['Ahmed Ali', '', 10, '', ''],     // valid, resolved by name
      ['', 'NOT-A-PLATE', 10, '', ''],   // bad plate, excluded
    ]);

    expect(await screen.findByText('بعض الأسطر بها مشكلة')).toBeInTheDocument();
    expect(screen.getByText(/الأسطر الصحيحة \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/صف 2: Ahmed Ali — سيتم استيراد 1 يوم/)).toBeInTheDocument();
  });

  it('flags only the specific gap day, not the whole plate row, when assignment history has a coverage gap', async () => {
    renderDialog({
      assignmentHistory: [
        { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-01' },
        // day 2 has no coverage
        { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-03', end_date: null },
      ],
    });

    await uploadFile([['', 'ABC 123', 10, 20, 30]]);

    // Only the single uncovered day is excluded, and the message names the recorded
    // handover periods so the admin can see why that day fell outside them.
    const issue = await screen.findByText(/لوحة «ABC 123» — مسجّلة/);
    expect(issue).toHaveTextContent('1 يوم (2)');
    expect(issue).toHaveTextContent('2026-07-01 ← 2026-07-01');
    expect(issue).toHaveTextContent('2026-07-03 ← حتى الآن');
  });

  it('reports an unrecognised plate as a plate-format problem, not as a missing handover', async () => {
    renderDialog();

    await uploadFile([['', 'NOT-A-PLATE', 10, 20, 30]]);

    const issue = await screen.findByText(/لوحة «NOT-A-PLATE»/);
    expect(issue).toHaveTextContent('غير موجودة في سجل تسليم المركبات');
    // Points at the actual fix — matching the stored plate format — rather than at dates.
    expect(issue).toHaveTextContent('صفحة المركبات');
  });

  it('pauses for confirmation when days are attributed by inference, even with no errors, then imports them', async () => {
    // Handover recorded on the 3rd, but the file has fuel for days 1-3.
    const { bulkUpsertDailyMileage } = renderDialog({
      assignmentHistory: [
        { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-03', end_date: null },
      ],
    });

    await uploadFile([['', 'ABC 123', 10, 20, 30]]);

    // Nothing is blocked, so the dialog frames it as a review rather than an error.
    expect(await screen.findByText('مراجعة قبل الاستيراد')).toBeInTheDocument();
    const assumed = screen.getByText(/لوحة «ABC 123» — 2 يوم/);
    expect(assumed).toHaveTextContent('(1-2)');
    expect(assumed).toHaveTextContent('2026-07-03');

    fireEvent.click(screen.getByRole('button', { name: 'الاستمرار والاستيراد' }));

    // All three days import, the inferred two included.
    await waitFor(() => expect(bulkUpsertDailyMileage).toHaveBeenCalled());
    expect(bulkUpsertDailyMileage.mock.calls[0][0]).toEqual([
      { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
      { employee_id: 'e1', date: '2026-07-02', km_total: 0, fuel_cost: 20, notes: null },
      { employee_id: 'e1', date: '2026-07-03', km_total: 0, fuel_cost: 30, notes: null },
    ]);
  });

  it('collapses every failing day of one plate into a single line with a day range', async () => {
    renderDialog();

    // All three days fail for the same plate: one line reading "3 يوم (1-3)", not three lines.
    await uploadFile([['', 'NOT-A-PLATE', 10, 20, 30]]);

    await screen.findByText('بعض الأسطر بها مشكلة');
    const issues = screen.getAllByText(/لوحة «NOT-A-PLATE»/);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toHaveTextContent('3 يوم (1-3)');
  });
});
