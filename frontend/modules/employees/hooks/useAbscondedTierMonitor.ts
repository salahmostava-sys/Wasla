import { useEffect, useRef, useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  type AbscondedTierAlert,
  type Employee,
  type TierRow,
} from '@modules/employees/types/tier.types';

interface UseAbscondedTierMonitorOptions {
  tiers: TierRow[];
  employees: Employee[];
  canEdit: boolean;
  refetch: () => Promise<unknown>;
}

export function findAbscondedTierAlertCandidate(
  tiers: TierRow[],
  employees: Employee[],
  processedEmployeeIds: ReadonlySet<string>,
): Omit<AbscondedTierAlert, 'vehiclePlate'> | null {
  const abscondedEmployeeIds = new Set(
    employees
      .filter((employee) => employee.sponsorship_status === 'absconded')
      .map((employee) => employee.id),
  );
  const firstAffectedTier = tiers.find((tier) => (
    abscondedEmployeeIds.has(tier.employee_id)
    && !processedEmployeeIds.has(tier.employee_id)
    && tier.delivery_status === STATUS_DELIVERED
  ));
  if (!firstAffectedTier) return null;

  const employee = employees.find(({ id }) => id === firstAffectedTier.employee_id);
  return {
    name: employee?.name || '—',
    simNumber: firstAffectedTier.sim_number || '—',
    tierIds: tiers
      .filter((tier) => (
        tier.employee_id === firstAffectedTier.employee_id
        && tier.delivery_status === STATUS_DELIVERED
      ))
      .map(({ id }) => id),
    employeeId: firstAffectedTier.employee_id,
  };
}

export function useAbscondedTierMonitor({
  tiers,
  employees,
  canEdit,
  refetch,
}: Readonly<UseAbscondedTierMonitorOptions>) {
  const { toast } = useToast();
  const processedEmployeeIds = useRef(new Set<string>());
  const [alert, setAlert] = useState<AbscondedTierAlert | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const candidate = findAbscondedTierAlertCandidate(tiers, employees, processedEmployeeIds.current);
    if (!candidate) return;
    processedEmployeeIds.current.add(candidate.employeeId);
    let active = true;

    const loadVehiclePlate = async () => {
      let vehiclePlate = 'غير مسجلة';
      try {
        const assignments = await employeeTierService.getActiveAssignmentWithVehicleByEmployee(candidate.employeeId);
        const firstAssignment = assignments?.[0] as { vehicles?: { plate_number?: string | null } } | undefined;
        vehiclePlate = firstAssignment?.vehicles?.plate_number || vehiclePlate;
      } catch (error: unknown) {
        logError('[EmployeeTiers] failed to load absconded employee vehicle', error);
      }
      if (active) setAlert({ ...candidate, vehiclePlate });
    };

    void loadVehiclePlate();
    return () => { active = false; };
  }, [employees, tiers]);

  const dismiss = () => setAlert(null);

  const confirm = async () => {
    if (!alert) return;
    if (!canEdit) {
      toast({ title: 'صلاحية غير كافية', description: 'ليس لديك صلاحية التعديل', variant: 'destructive' });
      dismiss();
      return;
    }

    setUpdating(true);
    try {
      for (const tierId of alert.tierIds) {
        await employeeTierService.updateTier(tierId, { delivery_status: STATUS_NOT_DELIVERED });
      }
      toast({ title: 'تم التحديث', description: `تم تغيير حالة ${alert.tierIds.length} شريحة إلى "غير مسلّمة"` });
      void refetch().catch((error: unknown) => {
        logError('[EmployeeTiers] refresh after absconded update failed', error);
      });
    } catch (error: unknown) {
      logError('[EmployeeTiers] failed to update absconded tiers', error);
      toast({ title: 'خطأ', description: 'فشل تحديث حالة الشرائح', variant: 'destructive' });
    } finally {
      setUpdating(false);
      dismiss();
    }
  };

  return { alert, updating, dismiss, confirm };
}
