import { createRef, useState, type RefObject } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { ResultRow, ViolationForm } from '@modules/violations/types/violation.types';
import ViolationSearchTab from './ViolationSearchTab';

const recordedRow: ResultRow = {
  assignment_id: 'asg-1',
  employee_id: 'emp-1',
  employee_name: 'سالم خالد',
  national_id: null,
  violation_details: 'لوحة: ا ب ج 1234',
  violation_date: '2026-05-01',
  amount: 150,
  status: 'recorded',
  external_deduction_id: 'ded-1',
};

function VehicleSuggestionHarness() {
  const [form, setForm] = useState<ViolationForm>({
    plate_number: '123', selected_vehicle_id: null, violation_datetime: '',
    violation_date_only: '', amount: '', note: '', place: '', use_time: true,
  });
  const [showSuggestions, setShowSuggestions] = useState(true);
  const noop = () => { /* the search tab does not exercise these callbacks */ };

  return (
    <ViolationSearchTab
      form={form} setForm={setForm}
      suggestions={[{ id: 'vehicle-1', plate_number: 'ا ب ج 1234', plate_number_en: null, brand: 'Honda', type: 'motorcycle' }]}
      showSuggestions={showSuggestions} setShowSuggestions={setShowSuggestions}
      suggRef={createRef<HTMLDivElement>() as RefObject<HTMLDivElement>}
      selectVehicle={(vehicle) => {
        setForm((current) => ({ ...current, selected_vehicle_id: vehicle.id, plate_number: vehicle.plate_number }));
        setShowSuggestions(false);
      }}
      handleSearch={noop} handleReset={noop} searching={false} noVehicle={false} results={null}
      dateDisplay="" perms={{ can_edit: true, can_delete: true }} assigningEmployeeId={null}
      handleAssign={noop} handleDeleteSearchResultRow={noop} handleTransferSearchRowToSaved={noop}
      deletingSearchDeductionId={null} setResults={noop} setNoVehicle={noop} setAssigningEmployeeId={noop}
    />
  );
}

describe('UX-03 vehicle suggestion keyboard activation', () => {
  it('selects a focused vehicle without requiring a mouse-down event', async () => {
    await i18n.changeLanguage('ar');
    render(<VehicleSuggestionHarness />);
    const suggestion = screen.getByRole('button', { name: /ا ب ج 1234/u });
    suggestion.focus();

    // Enter/Space activation emits a click with detail=0 and no mouse-down.
    // jsdom does not synthesize this native default action from key events.
    fireEvent.click(suggestion, { detail: 0 });

    expect(screen.getByLabelText(/رقم لوحة المركبة/u)).toHaveValue('ا ب ج 1234');
    expect(screen.queryByRole('button', { name: /ا ب ج 1234/u })).not.toBeInTheDocument();
  });
});

describe('ViolationSearchTab delete confirmation', () => {
  it('deletes a recorded search result only after confirming in the app dialog', async () => {
    await i18n.changeLanguage('ar');
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    const handleDeleteSearchResultRow = vi.fn().mockResolvedValue(undefined);

    render(
      <ViolationSearchTab
        form={{ plate_number: '', selected_vehicle_id: null, violation_datetime: '', violation_date_only: '', amount: '', note: '', place: '', use_time: true }}
        setForm={vi.fn()}
        suggestions={[]}
        showSuggestions={false}
        setShowSuggestions={vi.fn()}
        suggRef={createRef<HTMLDivElement>() as RefObject<HTMLDivElement>}
        selectVehicle={vi.fn()}
        handleSearch={vi.fn()}
        handleReset={vi.fn()}
        searching={false}
        noVehicle={false}
        results={[recordedRow]}
        dateDisplay=""
        perms={{ can_edit: true, can_delete: true }}
        assigningEmployeeId={null}
        handleAssign={vi.fn()}
        handleDeleteSearchResultRow={handleDeleteSearchResultRow}
        handleTransferSearchRowToSaved={vi.fn()}
        deletingSearchDeductionId={null}
        setResults={vi.fn()}
        setNoVehicle={vi.fn()}
        setAssigningEmployeeId={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmSearchViolationDeleteDescription', { name: 'سالم خالد' }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(handleDeleteSearchResultRow).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(handleDeleteSearchResultRow).toHaveBeenCalledTimes(1));
    expect(handleDeleteSearchResultRow).toHaveBeenCalledWith(recordedRow);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
