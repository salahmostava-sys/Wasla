import { useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { useToast } from '@shared/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import { validateTierRow } from '@modules/employees/lib/tierRowValidation';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  type TierRow,
} from '@modules/employees/types/tier.types';
import { todayISO } from '@shared/lib/formatters';
import { useTl } from '@app/i18n/literals';

function emptyTierRow(): Partial<TierRow> {
  return {
    sim_number: '',
    employee_id: '',
    package_type: '',
    renewal_date: '',
    delivery_status: STATUS_DELIVERED,
    app_ids: [],
    notes: '',
  };
}

interface UseTierRowEditorOptions {
  canEdit: boolean;
  canDelete: boolean;
  refetch: () => Promise<unknown>;
  /**
   * Optional extra programmatic gate for `bulkDelete`. The UI confirmation is the
   * DestructiveConfirmDialog driven by `requestBulkDelete` / `bulkDeleteConfirmOpen`;
   * there is deliberately no native `confirm()` fallback.
   */
  confirmDelete?: (message: string) => boolean;
}

export function areAllVisibleTiersSelected(
  visibleIds: readonly string[],
  selectedIds: ReadonlySet<string>,
) {
  return visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
}

export function toggleVisibleTierSelection(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[],
  checked: boolean,
) {
  const next = new Set(selectedIds);
  visibleIds.forEach((id) => {
    if (checked) next.add(id);
    else next.delete(id);
  });
  return next;
}

function clearNoteDraft(
  current: Record<string, Partial<TierRow>>,
  id: string,
): Record<string, Partial<TierRow>> {
  const existing = current[id];
  if (!existing || !('notes' in existing)) return current;
  const { notes: _notes, ...rest } = existing;
  const next = { ...current };
  if (Object.keys(rest).length === 0) {
    Reflect.deleteProperty(next, id);
  } else {
    next[id] = rest;
  }
  return next;
}

/** Trimmed draft vs. saved notes for a row; `nextNotes` is null when the draft is blank. */
function resolveNotesChange(draft: Partial<TierRow> | undefined, tier: TierRow) {
  const nextNotes = (draft?.notes ?? tier.notes ?? '').trim();
  const currentNotes = (tier.notes ?? '').trim();
  return { changed: nextNotes !== currentNotes, nextNotes: nextNotes || null };
}

export function useTierRowEditor({
  canEdit,
  canDelete,
  refetch,
  confirmDelete,
}: UseTierRowEditorOptions) {
  const tl = useTl();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [editRows, setEditRows] = useState<Record<string, Partial<TierRow>>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [addingRow, setAddingRow] = useState(false);
  const [newRow, setNewRow] = useState<Partial<TierRow>>(emptyTierRow);
  const [savingNew, setSavingNew] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [newRowError, setNewRowError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const validationMessages = {
    packageRequired: t('communicationsPackageRequired'),
    invalidData: t('communicationsInvalidData'),
  };

  const patchNewRow: typeof setNewRow = (update) => {
    setNewRow(update);
    setNewRowError(null);
  };

  const refreshData = () => {
    void refetch().catch((error: unknown) => {
      logError('EmployeeTiers: Refresh after mutation failed', error);
    });
  };

  const getRow = (tier: TierRow) => ({ ...tier, ...editRows[tier.id] });
  const isDirty = (tier: TierRow) => Boolean(editRows[tier.id]);
  const patchRow = (id: string, patch: Partial<TierRow>) => {
    setEditRows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
    setRowErrors((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      Reflect.deleteProperty(next, id);
      return next;
    });
  };
  const cancelRow = (id: string) => {
    setEditRows((current) => {
      const next = { ...current };
      Reflect.deleteProperty(next, id);
      return next;
    });
    setRowErrors((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      Reflect.deleteProperty(next, id);
      return next;
    });
  };

  const saveRow = async (tier: TierRow) => {
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoEditPermission'), variant: 'destructive' });
      return false;
    }
    const merged = getRow(tier);
    const validationError = validateTierRow(merged, validationMessages);
    if (validationError) {
      setRowErrors((current) => ({ ...current, [tier.id]: validationError }));
      return false;
    }
    setSavingId(tier.id);
    try {
      await employeeTierService.updateTier(tier.id, {
        sim_number: merged.sim_number || null,
        employee_id: merged.employee_id || null,
        package_type: merged.package_type,
        renewal_date: merged.renewal_date,
        delivery_status: merged.delivery_status,
        app_ids: merged.app_ids,
        notes: merged.notes?.trim() || null,
      });
      toast({ title: t('communicationsSaved') });
      cancelRow(tier.id);
      refreshData();
      return true;
    } catch (error: unknown) {
      toast({ title: t('error'), description: getErrorMessage(error, t('communicationsSaveError')), variant: 'destructive' });
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const saveNew = async () => {
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoAddPermission'), variant: 'destructive' });
      return false;
    }
    const validationError = validateTierRow(newRow, validationMessages);
    if (validationError) {
      setNewRowError(validationError);
      return false;
    }
    setSavingNew(true);
    try {
      const today = todayISO();
      await employeeTierService.createTier({
        sim_number: newRow.sim_number || null,
        employee_id: newRow.employee_id || null,
        package_type: newRow.package_type ?? '',
        renewal_date: newRow.renewal_date || today,
        delivery_status: newRow.delivery_status || STATUS_DELIVERED,
        app_ids: newRow.app_ids || [],
        notes: newRow.notes?.trim() || null,
        start_date: today,
      });
      toast({ title: t('communicationsAdded') });
      setAddingRow(false);
      setNewRow(emptyTierRow());
      setNewRowError(null);
      refreshData();
      return true;
    } catch (error: unknown) {
      toast({ title: t('error'), description: getErrorMessage(error, t('communicationsCreateError')), variant: 'destructive' });
      return false;
    } finally {
      setSavingNew(false);
    }
  };

  const saveNotes = async (tier: TierRow) => {
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoEditPermission'), variant: 'destructive' });
      return false;
    }
    const { changed, nextNotes } = resolveNotesChange(editRows[tier.id], tier);
    if (!changed) {
      setEditRows((current) => clearNoteDraft(current, tier.id));
      return true;
    }
    setSavingId(tier.id);
    try {
      await employeeTierService.updateTier(tier.id, { notes: nextNotes });
      toast({ title: t('communicationsSaved') });
      setEditRows((current) => clearNoteDraft(current, tier.id));
      refreshData();
      return true;
    } catch (error: unknown) {
      toast({ title: t('error'), description: getErrorMessage(error, t('communicationsSaveError')), variant: 'destructive' });
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const unassignRow = async (tier: TierRow) => {
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoEditPermission'), variant: 'destructive' });
      return false;
    }
    setSavingId(tier.id);
    try {
      await employeeTierService.updateTier(tier.id, {
        employee_id: null,
        delivery_status: STATUS_NOT_DELIVERED,
      });
      toast({ title: t('communicationsUnassignedSuccess') });
      cancelRow(tier.id);
      refreshData();
      return true;
    } catch (error: unknown) {
      toast({ title: t('error'), description: getErrorMessage(error, t('communicationsSaveError')), variant: 'destructive' });
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const deleteRow = async (tier: TierRow) => {
    if (!canDelete) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoDeletePermission'), variant: 'destructive' });
      return false;
    }
    setDeletingId(tier.id);
    try {
      await employeeTierService.deleteTier(tier.id);
      toast({ title: t('communicationsDeleted') });
      refreshData();
      return true;
    } catch (error: unknown) {
      logError('EmployeeTiers: Delete error', error);
      toast({ title: t('error'), description: getErrorMessage(error, t('communicationsDeleteError')), variant: 'destructive' });
      return false;
    } finally {
      setDeletingId(null);
    }
  };

  /** Opens the bulk-delete confirmation dialog; nothing is deleted until `bulkDelete` runs. */
  const requestBulkDelete = () => {
    if (!canDelete || selectedIds.size === 0) return;
    setBulkDeleteConfirmOpen(true);
  };

  const cancelBulkDelete = () => {
    if (!bulkDeleting) setBulkDeleteConfirmOpen(false);
  };

  /** The confirmed action — called by the confirmation dialog. */
  const bulkDelete = async () => {
    if (!canDelete || selectedIds.size === 0) {
      setBulkDeleteConfirmOpen(false);
      return;
    }
    if (confirmDelete && !confirmDelete(t('confirmTiersBulkDeleteDescription', { count: selectedIds.size }))) {
      setBulkDeleteConfirmOpen(false);
      return;
    }
    setBulkDeleting(true);
    try {
      await employeeTierService.deleteTiers([...selectedIds]);
      toast({ title: tl('تم مسح الشرائح المحددة') });
      setSelectedIds(new Set());
      refreshData();
    } catch (error: unknown) {
      logError('EmployeeTiers: Bulk delete error', error);
      toast({ title: tl('خطأ'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setBulkDeleting(false);
      setBulkDeleteConfirmOpen(false);
    }
  };

  return {
    addingRow,
    setAddingRow,
    newRow,
    setNewRow: patchNewRow,
    newRowError,
    savingNew,
    selectedIds,
    setSelectedIds,
    bulkDeleting,
    bulkDeleteConfirmOpen,
    requestBulkDelete,
    cancelBulkDelete,
    savingId,
    deletingId,
    getRow,
    isDirty,
    rowErrors,
    patchRow,
    cancelRow,
    saveRow,
    saveNotes,
    unassignRow,
    saveNew,
    deleteRow,
    bulkDelete,
  };
}

export type TierRowEditor = ReturnType<typeof useTierRowEditor>;
