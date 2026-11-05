import { useCallback, useEffect, useRef, useState } from 'react';
import { vehicleService } from '@services/vehicleService';
import { getErrorMessage } from '@services/serviceError';
import type { VehicleInventoryRow } from '@services/vehicleReportService';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import type { Vehicle } from '@modules/vehicles/types';
import { tl as tlNow } from '@app/i18n/literals';

interface UseMotorcycleInventoryControllerOptions {
  vehicles: VehicleInventoryRow[];
  canEdit: boolean;
  refetch: () => Promise<unknown>;
  prefetchForm: () => void;
}

type QuickVehiclePatch = Partial<Pick<VehicleInventoryRow, 'status' | 'has_fuel_chip'>>;

export function useMotorcycleInventoryController({
  vehicles,
  canEdit,
  refetch,
  prefetchForm,
}: Readonly<UseMotorcycleInventoryControllerOptions>) {
  const { toast } = useToast();
  const [rows, setRows] = useState(vehicles);
  const [showForm, setShowForm] = useState(false);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [deleteVehicle, setDeleteVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState(false);
  const [detailsVehicle, setDetailsVehicle] = useState<Vehicle | null>(null);
  const [updatingVehicleId, setUpdatingVehicleId] = useState<string | null>(null);
  // Mirrors updatingVehicleId so updateVehicle stays referentially stable for memoized rows.
  const updatingRef = useRef(false);

  useEffect(() => setRows(vehicles), [vehicles]);

  const closeForm = useCallback(() => {
    setShowForm(false);
    setEditVehicle(null);
  }, []);
  const openCreateForm = useCallback(() => {
    prefetchForm();
    setEditVehicle(null);
    setShowForm(true);
  }, [prefetchForm]);
  const openEditForm = useCallback((vehicle: Vehicle) => {
    prefetchForm();
    setEditVehicle(vehicle);
    setShowForm(true);
  }, [prefetchForm]);

  const refreshRows = useCallback(() => {
    void refetch().catch((error: unknown) => {
      logError('[Motorcycles] refresh after mutation failed', error);
    });
  }, [refetch]);

  const confirmDeleteVehicle = useCallback(async () => {
    if (!deleteVehicle) return;
    setDeletingVehicle(true);
    try {
      await vehicleService.delete(deleteVehicle.id);
      toast({ title: tlNow('تم حذف المركبة') });
      refreshRows();
    } catch (error: unknown) {
      logError('[Motorcycles] delete failed', error);
      toast({
        title: tlNow('خطأ في الحذف'),
        description: getErrorMessage(error, tlNow('حدث خطأ غير متوقع')),
        variant: 'destructive',
      });
    } finally {
      setDeletingVehicle(false);
      setDeleteVehicle(null);
    }
  }, [deleteVehicle, refreshRows, toast]);

  const updateVehicle = useCallback(async (
    vehicle: VehicleInventoryRow,
    patch: QuickVehiclePatch,
    successMessage: string,
  ) => {
    if (!canEdit || updatingRef.current) return;
    updatingRef.current = true;
    setUpdatingVehicleId(vehicle.id);
    setRows((current) => current.map((row) => row.id === vehicle.id ? { ...row, ...patch } : row));
    try {
      await vehicleService.update(vehicle.id, patch);
      toast({ title: tlNow('تم التحديث'), description: successMessage });
      refreshRows();
    } catch (error: unknown) {
      setRows((current) => current.map((row) => row.id === vehicle.id ? vehicle : row));
      logError('[Motorcycles] quick vehicle update failed', error);
      toast({
        title: tlNow('تعذر تحديث المركبة'),
        description: getErrorMessage(error, tlNow('تمت إعادة الحالة السابقة')),
        variant: 'destructive',
      });
    } finally {
      updatingRef.current = false;
      setUpdatingVehicleId(null);
    }
  }, [canEdit, refreshRows, toast]);

  return {
    rows,
    showForm,
    editVehicle,
    closeForm,
    openCreateForm,
    openEditForm,
    deleteVehicle,
    setDeleteVehicle,
    deletingVehicle,
    confirmDeleteVehicle,
    detailsVehicle,
    setDetailsVehicle,
    updatingVehicleId,
    updateVehicle,
  };
}
