import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResultRow } from '@modules/violations/types/violation.types';
import { useViolationTable } from './useViolationTable';

// Every mocked hook result is a stable reference. `useQuery` is mocked with settled data
// because the hook defaults `data` to a fresh `[]` while loading and mirrors it into state
// through an effect; under act() that pre-existing pattern re-renders without end, so a
// real pending query cannot be rendered here.
const mocks = vi.hoisted(() => {
  const toast = vi.fn();
  const refetch = vi.fn();
  return {
    deleteViolation: vi.fn(),
    deleteViolations: vi.fn(),
    findVehiclesByPlateQuery: vi.fn(),
    getAssignmentsByVehicleIds: vi.fn(),
    findMatchingAdvanceForFine: vi.fn(),
    createAdvanceFromFine: vi.fn(),
    createSingleInstallment: vi.fn(),
    deleteAdvanceById: vi.fn(),
    updateViolation: vi.fn(),
    toast,
    refetch,
    toastApi: { toast },
    queryResult: { data: [] as unknown[], isLoading: false, error: null, refetch },
    permissions: { permissions: { can_view: true, can_edit: true, can_delete: true } },
    authGate: { enabled: true, userId: 'user-1' },
  };
});

vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: () => mocks.queryResult,
}));
vi.mock('@services/violationService', () => ({
  violationService: {
    deleteViolation: mocks.deleteViolation,
    deleteViolations: mocks.deleteViolations,
    findVehiclesByPlateQuery: mocks.findVehiclesByPlateQuery,
    getAssignmentsByVehicleIds: mocks.getAssignmentsByVehicleIds,
    findMatchingAdvanceForFine: mocks.findMatchingAdvanceForFine,
    createAdvanceFromFine: mocks.createAdvanceFromFine,
    createSingleInstallment: mocks.createSingleInstallment,
    deleteAdvanceById: mocks.deleteAdvanceById,
    updateViolation: mocks.updateViolation,
  },
}));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => mocks.toastApi }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => mocks.permissions }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => mocks.authGate,
  authQueryUserId: (id: string | null | undefined) => id ?? '',
}));

describe('useViolationTable deletes (confirmation lives in the dialogs)', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refetch.mockResolvedValue(undefined);
    mocks.deleteViolation.mockResolvedValue(undefined);
    mocks.deleteViolations.mockResolvedValue(undefined);
    confirmSpy = vi.spyOn(globalThis, 'confirm').mockReturnValue(false);
  });

  afterEach(() => confirmSpy.mockRestore());

  it('bulk delete runs once without a native confirm prompt', async () => {
    const { result } = renderHook(() => useViolationTable());

    await act(async () => result.current.handleDeleteViolations(['v-1', 'v-2']));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mocks.deleteViolations).toHaveBeenCalledTimes(1);
    expect(mocks.deleteViolations).toHaveBeenCalledWith(['v-1', 'v-2']);
  });

  it('search-result deduction delete runs once without a native confirm prompt', async () => {
    const row: ResultRow = {
      assignment_id: 'asg-1',
      employee_id: 'emp-1',
      employee_name: 'سالم',
      national_id: null,
      violation_details: '—',
      violation_date: '2026-05-01',
      amount: 100,
      status: 'recorded',
      external_deduction_id: 'ded-1',
    };
    const { result } = renderHook(() => useViolationTable());

    await act(async () => result.current.handleDeleteSearchResultRow(row));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mocks.deleteViolation).toHaveBeenCalledTimes(1);
    expect(mocks.deleteViolation).toHaveBeenCalledWith('ded-1');
  });
});

describe('useViolationTable search and advance conversion failures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refetch.mockResolvedValue(undefined);
  });

  it('a failing assignment lookup re-enables the search and reports the error', async () => {
    mocks.getAssignmentsByVehicleIds.mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useViolationTable());
    act(() => result.current.setForm((f) => ({
      ...f, plate_number: 'ABC123', selected_vehicle_id: 'veh-1', use_time: false,
      violation_date_only: '2026-05-01', amount: '100',
    })));

    await act(async () => result.current.handleSearch());

    expect(result.current.searching).toBe(false);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });

  const violation = {
    id: 'vio-1', employee_id: 'emp-1', employee_name: 'سالم', national_id: null,
    violation_details: 'x', incident_date: '2026-05-01', amount: 500, apply_month: '2026-06',
    status: 'approved', linked_advance_id: null,
  };

  it('removes the new advance when its installment cannot be created', async () => {
    mocks.findMatchingAdvanceForFine.mockResolvedValue([]);
    mocks.createAdvanceFromFine.mockResolvedValue({ id: 'adv-1' });
    mocks.createSingleInstallment.mockRejectedValue(new Error('rls'));
    mocks.deleteAdvanceById.mockResolvedValue(undefined);
    const { result } = renderHook(() => useViolationTable());

    await act(async () => result.current.handleConvertToAdvance(violation as never));

    expect(mocks.deleteAdvanceById).toHaveBeenCalledWith('adv-1');
    expect(result.current.convertingId).toBeNull();
  });

  it('a failing duplicate check shows an error instead of failing silently', async () => {
    mocks.findMatchingAdvanceForFine.mockRejectedValue(new Error('timeout'));
    const { result } = renderHook(() => useViolationTable());

    await act(async () => result.current.handleConvertToAdvance(violation as never));

    expect(mocks.createAdvanceFromFine).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });
});

describe('useViolationTable plate autocomplete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mocks.refetch.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('a failing plate lookup is handled and leaves no suggestions', async () => {
    mocks.findVehiclesByPlateQuery.mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useViolationTable());

    act(() => result.current.setForm((f) => ({ ...f, plate_number: 'ABC' })));
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });

    expect(mocks.findVehiclesByPlateQuery).toHaveBeenCalledWith('ABC');
    expect(result.current.suggestions).toEqual([]);
  });
});
