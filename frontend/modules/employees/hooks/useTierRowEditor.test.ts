import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TierRow } from '@modules/employees/types/tier.types';
import {
  areAllVisibleTiersSelected,
  toggleVisibleTierSelection,
  useTierRowEditor,
} from './useTierRowEditor';

const mocks = vi.hoisted(() => ({
  updateTier: vi.fn(),
  createTier: vi.fn(),
  deleteTiers: vi.fn(),
  deleteTier: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@services/employeeTierService', () => ({
  employeeTierService: {
    updateTier: mocks.updateTier,
    createTier: mocks.createTier,
    deleteTiers: mocks.deleteTiers,
    deleteTier: mocks.deleteTier,
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

const tier: TierRow = {
  id: 'tier-1',
  sim_number: '0500000000',
  employee_id: 'employee-1',
  package_type: '5GB',
  renewal_date: '2026-09-01',
  delivery_status: 'delivered',
  app_ids: ['app-1'],
  notes: null,
  created_at: '2026-08-01T00:00:00Z',
};

describe('useTierRowEditor', () => {
  beforeEach(() => vi.clearAllMocks());

  it('clears validation errors on correction and restores the original row on cancel', async () => {
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true, canDelete: true, refetch: vi.fn(),
    }));
    act(() => result.current.patchRow(tier.id, { package_type: '' }));
    await act(() => result.current.saveRow(tier));
    expect(result.current.rowErrors[tier.id]).toBeTruthy();
    act(() => result.current.patchRow(tier.id, { package_type: '20GB' }));
    expect(result.current.rowErrors).not.toHaveProperty(tier.id);
    act(() => result.current.patchRow(tier.id, { package_type: ' ' }));
    await act(() => result.current.saveRow(tier));
    expect(result.current.rowErrors[tier.id]).toBeTruthy();
    act(() => result.current.cancelRow(tier.id));
    expect(result.current.rowErrors).not.toHaveProperty(tier.id);
    expect(result.current.isDirty(tier)).toBe(false);
    expect(mocks.updateTier).not.toHaveBeenCalled();
  });

  it('blocks row saves when edit permission is missing', async () => {
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: false,
      canDelete: false,
      refetch: vi.fn(),
    }));

    await act(() => result.current.saveRow(tier));

    expect(mocks.updateTier).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'صلاحية غير كافية' }));
  });

  it('persists a patched row, clears dirty state, and refreshes the page data', async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mocks.updateTier.mockResolvedValue(undefined);
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch,
    }));

    act(() => result.current.patchRow(tier.id, { package_type: '20GB', notes: 'محدثة' }));
    expect(result.current.isDirty(tier)).toBe(true);
    await act(() => result.current.saveRow(tier));

    expect(mocks.updateTier).toHaveBeenCalledWith(tier.id, expect.objectContaining({ package_type: '20GB', notes: 'محدثة' }));
    expect(result.current.isDirty(tier)).toBe(false);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('clears a row validation error as soon as the row is patched', async () => {
    const { result } = renderHook(() => useTierRowEditor({ canEdit: true, canDelete: true, refetch: vi.fn() }));

    act(() => result.current.patchRow(tier.id, { package_type: '' }));
    await act(() => result.current.saveRow(tier));
    expect(result.current.rowErrors[tier.id]).toBeTruthy();
    expect(mocks.updateTier).not.toHaveBeenCalled();

    act(() => result.current.patchRow(tier.id, { package_type: '10GB' }));
    expect(result.current.rowErrors[tier.id]).toBeUndefined();
  });

  it('clears the row error together with the draft when the edit is cancelled', async () => {
    const { result } = renderHook(() => useTierRowEditor({ canEdit: true, canDelete: true, refetch: vi.fn() }));

    act(() => result.current.patchRow(tier.id, { package_type: '' }));
    await act(() => result.current.saveRow(tier));
    expect(result.current.rowErrors[tier.id]).toBeTruthy();

    act(() => result.current.cancelRow(tier.id));
    expect(result.current.rowErrors[tier.id]).toBeUndefined();
    expect(result.current.isDirty(tier)).toBe(false);
  });

  it('deletes one row only after the confirmation dialog calls deleteRow', async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mocks.deleteTier.mockResolvedValue(undefined);
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch,
    }));

    await act(() => result.current.deleteRow(tier));

    expect(mocks.deleteTier).toHaveBeenCalledWith(tier.id);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('saves only the notes field on inline note edits and skips unchanged values', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mocks.updateTier.mockImplementation(() => Promise.resolve());
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch,
    }));

    const tierWithoutPackage: TierRow = { ...tier, package_type: '', notes: 'قديم' };
    act(() => result.current.patchRow(tierWithoutPackage.id, { notes: '  قديم  ' }));
    await act(async () => { await result.current.saveNotes(tierWithoutPackage); });

    expect(mocks.updateTier).not.toHaveBeenCalled();
    expect(result.current.isDirty(tierWithoutPackage)).toBe(false);

    act(() => result.current.patchRow(tierWithoutPackage.id, { notes: 'جديد' }));
    await act(async () => { await result.current.saveNotes(tierWithoutPackage); });

    expect(mocks.updateTier).toHaveBeenCalledWith(tierWithoutPackage.id, { notes: 'جديد' });
    expect(result.current.isDirty(tierWithoutPackage)).toBe(false);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('unassigns a row by clearing employee_id, marking not_delivered, and clearing pending draft', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    mocks.updateTier.mockImplementation(() => Promise.resolve());
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch,
    }));

    act(() => result.current.patchRow(tier.id, { notes: 'مؤقت' }));
    expect(result.current.isDirty(tier)).toBe(true);

    let ok = false;
    await act(async () => { ok = await result.current.unassignRow(tier); });

    expect(ok).toBe(true);
    expect(mocks.updateTier).toHaveBeenCalledWith(tier.id, {
      employee_id: null,
      delivery_status: 'not_delivered',
    });
    expect(result.current.isDirty(tier)).toBe(false);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('blocks unassignRow when edit permission is missing', async () => {
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: false,
      canDelete: false,
      refetch: vi.fn(),
    }));

    let ok = true;
    await act(async () => { ok = await result.current.unassignRow(tier); });

    expect(ok).toBe(false);
    expect(mocks.updateTier).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'صلاحية غير كافية' }));
  });

  it('deletes only confirmed selected rows', async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    const confirmDelete = vi.fn(() => true);
    mocks.deleteTiers.mockResolvedValue(undefined);
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch,
      confirmDelete,
    }));

    act(() => result.current.setSelectedIds(new Set(['tier-1', 'tier-2'])));
    await act(() => result.current.bulkDelete());

    expect(confirmDelete).toHaveBeenCalledWith('هل أنت متأكد من مسح 2 شريحة؟');
    expect(mocks.deleteTiers).toHaveBeenCalledWith(expect.arrayContaining(['tier-1', 'tier-2']));
    expect(result.current.selectedIds.size).toBe(0);
  });

  it('bulk delete goes through the dialog state and never calls native confirm', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    mocks.deleteTiers.mockResolvedValue(undefined);
    const { result } = renderHook(() => useTierRowEditor({
      canEdit: true,
      canDelete: true,
      refetch: vi.fn().mockResolvedValue(undefined),
    }));

    act(() => result.current.setSelectedIds(new Set(['tier-1', 'tier-2'])));
    act(() => result.current.requestBulkDelete());
    expect(result.current.bulkDeleteConfirmOpen).toBe(true);
    expect(mocks.deleteTiers).not.toHaveBeenCalled();

    act(() => result.current.cancelBulkDelete());
    expect(result.current.bulkDeleteConfirmOpen).toBe(false);
    expect(mocks.deleteTiers).not.toHaveBeenCalled();

    act(() => result.current.requestBulkDelete());
    await act(() => result.current.bulkDelete());

    expect(mocks.deleteTiers).toHaveBeenCalledTimes(1);
    expect(mocks.deleteTiers).toHaveBeenCalledWith(expect.arrayContaining(['tier-1', 'tier-2']));
    expect(result.current.bulkDeleteConfirmOpen).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});

describe('visible tier selection', () => {
  it('requires every visible row to be selected regardless of hidden selections', () => {
    expect(areAllVisibleTiersSelected(['tier-1', 'tier-2'], new Set(['hidden', 'tier-1']))).toBe(false);
    expect(areAllVisibleTiersSelected(['tier-1', 'tier-2'], new Set(['hidden', 'tier-1', 'tier-2']))).toBe(true);
  });

  it('changes only visible rows and preserves hidden selections', () => {
    const selected = new Set(['hidden', 'tier-1']);

    expect([...toggleVisibleTierSelection(selected, ['tier-1', 'tier-2'], false)]).toEqual(['hidden']);
    expect([...toggleVisibleTierSelection(selected, ['tier-1', 'tier-2'], true)]).toEqual(['hidden', 'tier-1', 'tier-2']);
  });
});
