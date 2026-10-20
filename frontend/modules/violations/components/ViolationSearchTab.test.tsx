import { createRef, type RefObject } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { ResultRow } from '@modules/violations/types/violation.types';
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
