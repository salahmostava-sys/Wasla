import { useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { useToast } from '@shared/hooks/use-toast';
import {
  STATUS_DELIVERED,
  type TierRow,
} from '@modules/employees/types/tier.types';

function emptyTierRow(): Partial<TierRow> {
  return {
    sim_number: '',
    employee_id: '',
    package_type: '',
    renewal_date: '',
    delivery_status: STATUS_DELIVERED,
    app_ids: [],
  };
}

interface UseTierRowEditorOptions {
  canEdit: boolean;
  canDelete: boolean;
  refetch: () => Promise<unknown>;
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

export function useTierRowEditor({
  canEdit,
  canDelete,
  refetch,
  confirmDelete = globalThis.confirm,
}: UseTierRowEditorOptions) {
  const { toast } = useToast();
  const [editRows, setEditRows] = useState<Record<string, Partial<TierRow>>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [addingRow, setAddingRow] = useState(false);
  const [newRow, setNewRow] = useState<Partial<TierRow>>(emptyTierRow);
  const [savingNew, setSavingNew] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const refreshData = () => {
    void refetch().catch((error: unknown) => {
      logError('EmployeeTiers: Refresh after mutation failed', error);
    });
  };

  const getRow = (tier: TierRow) => ({ ...tier, ...editRows[tier.id] });
  const isDirty = (tier: TierRow) => Boolean(editRows[tier.id]);
  const patchRow = (id: string, patch: Partial<TierRow>) => {
    setEditRows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  };
  const cancelRow = (id: string) => {
    setEditRows((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const saveRow = async (tier: TierRow) => {
    if (!canEdit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية التعديل', variant: 'destructive' });
      return;
    }
    const merged = getRow(tier);
    setSavingId(tier.id);
    try {
      await employeeTierService.updateTier(tier.id, {
        sim_number: merged.sim_number || null,
        employee_id: merged.employee_id || null,
        package_type: merged.package_type,
        renewal_date: merged.renewal_date,
        delivery_status: merged.delivery_status,
        app_ids: merged.app_ids,
      });
      toast({ title: 'تم الحفظ' });
      cancelRow(tier.id);
      refreshData();
    } catch (error: unknown) {
      toast({ title: 'خطأ', description: getErrorMessage(error, 'تعذر حفظ التعديل'), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const saveNew = async () => {
    if (!canEdit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية الإضافة', variant: 'destructive' });
      return;
    }
    setSavingNew(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await employeeTierService.createTier({
        sim_number: newRow.sim_number || null,
        employee_id: newRow.employee_id || null,
        package_type: newRow.package_type ?? '',
        renewal_date: newRow.renewal_date || today,
        delivery_status: newRow.delivery_status || STATUS_DELIVERED,
        app_ids: newRow.app_ids || [],
        start_date: today,
      });
      toast({ title: 'تمت الإضافة' });
      setAddingRow(false);
      setNewRow(emptyTierRow());
      refreshData();
    } catch (error: unknown) {
      toast({ title: 'خطأ', description: getErrorMessage(error, 'تعذر إنشاء السجل'), variant: 'destructive' });
    } finally {
      setSavingNew(false);
    }
  };

  const bulkDelete = async () => {
    if (!canDelete || selectedIds.size === 0) return;
    if (!confirmDelete(`هل أنت متأكد من مسح ${selectedIds.size} شريحة؟`)) return;
    setBulkDeleting(true);
    try {
      await employeeTierService.deleteTiers([...selectedIds]);
      toast({ title: 'تم مسح الشرائح المحددة' });
      setSelectedIds(new Set());
      refreshData();
    } catch (error: unknown) {
      logError('EmployeeTiers: Bulk delete error', error);
      toast({ title: 'خطأ', description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setBulkDeleting(false);
    }
  };

  return {
    addingRow,
    setAddingRow,
    newRow,
    setNewRow,
    savingNew,
    selectedIds,
    setSelectedIds,
    bulkDeleting,
    savingId,
    getRow,
    isDirty,
    patchRow,
    cancelRow,
    saveRow,
    saveNew,
    bulkDelete,
  };
}

export type TierRowEditor = ReturnType<typeof useTierRowEditor>;
