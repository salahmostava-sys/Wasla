import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { RentalViolationChargesTab } from './RentalViolationChargesTab';
import { violationService } from '@services/violationService';

// The row exactly as the service hands it over. RentalViolationCharge is deliberately
// wider (it tolerates a numeric arriving as a string), so building the mocks from that
// type would not satisfy the mocked signature.
type ChargeRow = Awaited<ReturnType<typeof violationService.getRentalViolationCharges>>[number];

vi.mock('@services/violationService', () => ({
  violationService: {
    getRentalViolationCharges: vi.fn(),
    updateRentalViolationChargeStatus: vi.fn(),
    deleteRentalViolationCharges: vi.fn(),
  },
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const charge = (overrides: Partial<ChargeRow> = {}): ChargeRow => ({
  id: 'charge-1',
  violation_number: 'V-101',
  incident_date: '2026-08-04',
  violation_time: '17:44',
  violation_city: 'جدة',
  amount: 113,
  violation_description: 'تجاوز السرعة',
  violation_plate_number: '9771 ب أ',
  violation_vehicle_brand: 'هوندا',
  note: null,
  lessor_name: 'شركة الرياض للتأجير',
  status: 'due',
  settled_at: null,
  ...overrides,
});

const renderTab = (props: { canEdit?: boolean; canDelete?: boolean } = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <RentalViolationChargesTab canEdit={props.canEdit ?? true} canDelete={props.canDelete ?? true} />
    </QueryClientProvider>,
  );
};

describe('RentalViolationChargesTab', () => {
  beforeEach(() => {
    vi.mocked(violationService.getRentalViolationCharges).mockReset();
    vi.mocked(violationService.updateRentalViolationChargeStatus).mockReset().mockResolvedValue(undefined);
  });

  it('groups charges under the lessor and shows what is still owed', async () => {
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([
      charge({ id: 'a', amount: 113 }),
      charge({ id: 'b', amount: 200, status: 'settled' }),
      charge({ id: 'c', amount: 50, lessor_name: 'مؤسسة جدة' }),
    ]);

    renderTab();

    expect(await screen.findByText('شركة الرياض للتأجير')).toBeInTheDocument();
    expect(screen.getByText('مؤسسة جدة')).toBeInTheDocument();
    // Outstanding excludes the collected 200, so the lessor line reads 113 not 313.
    expect(screen.getByText('مستحق: 113.00 ر.س')).toBeInTheDocument();
  });

  it('explains how charges get here when there are none', async () => {
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([]);

    renderTab();

    expect(await screen.findByText(/حدّد «التأجير» كمتسبب في تبويب مراجعة وإسناد/u)).toBeInTheDocument();
  });

  it('collects the selected charges', async () => {
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([charge()]);

    renderTab();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'تحديد المخالفة V-101' }));
    fireEvent.click(screen.getByRole('button', { name: /تحصيل/u }));

    await waitFor(() => {
      expect(violationService.updateRentalViolationChargeStatus).toHaveBeenCalledWith(['charge-1'], 'settled');
    });
  });

  it('U-M1 asks for confirmation in the app dialog before deleting selected charges', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([charge()]);
    vi.mocked(violationService.deleteRentalViolationCharges).mockReset().mockResolvedValue(undefined);

    renderTab();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'تحديد المخالفة V-101' }));
    fireEvent.click(screen.getByRole('button', { name: /^حذف$/u }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmRentalDeleteDescription', { count: 1 }));
    expect(violationService.deleteRentalViolationCharges).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(violationService.deleteRentalViolationCharges).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^حذف$/u }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(violationService.deleteRentalViolationCharges).toHaveBeenCalledWith(['charge-1']));
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('keeps a view-only account out of the status and delete actions', async () => {
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([charge()]);

    renderTab({ canEdit: false, canDelete: false });

    fireEvent.click(await screen.findByRole('checkbox', { name: 'تحديد المخالفة V-101' }));
    expect(screen.getByRole('button', { name: /تحصيل/u })).toBeDisabled();
    expect(screen.getByRole('button', { name: /حذف/u })).toBeDisabled();
    // Export stays available: reading what is owed is a view-level action.
    expect(screen.getByRole('button', { name: /تصدير/u })).toBeEnabled();
  });

  it('filters by lessor so one company can be pulled up alone', async () => {
    vi.mocked(violationService.getRentalViolationCharges).mockResolvedValue([
      charge({ id: 'a' }),
      charge({ id: 'b', violation_number: 'V-202', lessor_name: 'مؤسسة جدة' }),
    ]);

    renderTab();

    // Not "جدة" — that is also the city on both rows, and the search covers the city.
    fireEvent.change(await screen.findByLabelText('البحث في مخالفات التأجير'), { target: { value: 'مؤسسة' } });

    await waitFor(() => {
      expect(screen.queryByText('شركة الرياض للتأجير')).not.toBeInTheDocument();
    });
    expect(screen.getByText('مؤسسة جدة')).toBeInTheDocument();
  });
});
