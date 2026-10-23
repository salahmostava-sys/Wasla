import { useEffect, useMemo, useRef, useState } from 'react';
import { employeeTierService } from '@services/employeeTierService';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
  // Riders whose review was handled or postponed in this visit. The review used to
  // open by itself on every page load, putting a red "confirm" button in front of
  // anyone who simply opened the page; now it waits for an explicit click.
  const [handledEmployeeIds, setHandledEmployeeIds] = useState<ReadonlySet<string>>(() => new Set());
  const [alert, setAlert] = useState<AbscondedTierAlert | null>(null);
  const [updating, setUpdating] = useState(false);
  const [opening, setOpening] = useState(false);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const pending = useMemo(
    () => findAbscondedTierAlertCandidate(tiers, employees, handledEmployeeIds),
    [employees, handledEmployeeIds, tiers],
  );

  const pendingCount = useMemo(() => {
    let count = 0;
    let handled: ReadonlySet<string> = handledEmployeeIds;
    for (;;) {
      const next = findAbscondedTierAlertCandidate(tiers, employees, handled);
      if (!next) return count;
      count += 1;
      handled = new Set([...handled, next.employeeId]);
    }
  }, [employees, handledEmployeeIds, tiers]);

  const markHandled = (employeeId: string) => {
    setHandledEmployeeIds((previous) => new Set([...previous, employeeId]));
  };

  const openReview = async () => {
    if (!pending || opening) return;
    setOpening(true);
    let vehiclePlate = t('communicationsVehicleNotRecorded');
    try {
      const assignments = await employeeTierService.getActiveAssignmentWithVehicleByEmployee(pending.employeeId);
      const firstAssignment = assignments?.[0] as { vehicles?: { plate_number?: string | null } } | undefined;
      vehiclePlate = firstAssignment?.vehicles?.plate_number || vehiclePlate;
    } catch (error: unknown) {
      logError('[EmployeeTiers] failed to load absconded employee vehicle', error);
    } finally {
      if (activeRef.current) setOpening(false);
    }
    if (activeRef.current) setAlert({ ...pending, vehiclePlate });
  };

  const dismiss = () => {
    if (alert) markHandled(alert.employeeId);
    setAlert(null);
  };

  const confirm = async () => {
    if (!alert) return;
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoEditPermission'), variant: 'destructive' });
      dismiss();
      return;
    }

    setUpdating(true);
    try {
      for (const tierId of alert.tierIds) {
        await employeeTierService.updateTier(tierId, { delivery_status: STATUS_NOT_DELIVERED });
      }
      toast({ title: t('communicationsUpdated'), description: t('communicationsAbscondedUpdated', { count: alert.tierIds.length }) });
      void refetch().catch((error: unknown) => {
        logError('[EmployeeTiers] refresh after absconded update failed', error);
      });
    } catch (error: unknown) {
      logError('[EmployeeTiers] failed to update absconded tiers', error);
      toast({ title: t('error'), description: t('communicationsAbscondedUpdateError'), variant: 'destructive' });
    } finally {
      setUpdating(false);
      dismiss();
    }
  };

  return { pending, pendingCount, opening, openReview, alert, updating, dismiss, confirm };
}
