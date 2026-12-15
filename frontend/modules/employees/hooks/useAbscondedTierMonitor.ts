import { useEffect, useMemo, useState } from 'react';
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

export function findAbscondedTierAlertCandidates(
  tiers: TierRow[],
  employees: Employee[],
  processedEmployeeIds: ReadonlySet<string>,
): Omit<AbscondedTierAlert, 'vehiclePlate'>[] {
  const abscondedEmployees = new Map(
    employees
      .filter((employee) => employee.sponsorship_status === 'absconded')
      .map((employee) => [employee.id, employee] as const),
  );
  const grouped = new Map<string, Omit<AbscondedTierAlert, 'vehiclePlate'>>();
  for (const tier of tiers) {
    if (
      tier.delivery_status !== STATUS_DELIVERED
      || processedEmployeeIds.has(tier.employee_id)
    ) continue;
    const employee = abscondedEmployees.get(tier.employee_id);
    if (!employee) continue;
    const existing = grouped.get(tier.employee_id);
    if (existing) {
      existing.tierIds.push(tier.id);
    } else {
      grouped.set(tier.employee_id, {
        name: employee.name || '—',
        simNumber: tier.sim_number || '—',
        tierIds: [tier.id],
        employeeId: tier.employee_id,
      });
    }
  }
  return [...grouped.values()];
}

/** First affected rider only — kept for callers that want a single candidate. */
export function findAbscondedTierAlertCandidate(
  tiers: TierRow[],
  employees: Employee[],
  processedEmployeeIds: ReadonlySet<string>,
): Omit<AbscondedTierAlert, 'vehiclePlate'> | null {
  return findAbscondedTierAlertCandidates(tiers, employees, processedEmployeeIds)[0] ?? null;
}

/**
 * Collects every absconded rider that still holds delivered SIMs into ONE list, so the
 * page can show a single banner ("3 riders…" + Review) instead of a chain of modal
 * dialogs. Nothing is changed until the user confirms in the review dialog; "Later"
 * only hides the banner for this visit.
 */
export function useAbscondedTierMonitor({
  tiers,
  employees,
  canEdit,
  refetch,
}: Readonly<UseAbscondedTierMonitorOptions>) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [plates, setPlates] = useState<Record<string, string>>({});

  const candidates = useMemo(
    () => findAbscondedTierAlertCandidates(tiers, employees, new Set()),
    [employees, tiers],
  );
  const candidateKey = candidates.map(({ employeeId }) => employeeId).join('|');

  useEffect(() => {
    if (candidates.length === 0) return;
    let active = true;
    const notRecorded = t('communicationsVehicleNotRecorded');

    const loadPlates = async () => {
      const employeeIds = candidates.map(({ employeeId }) => employeeId);
      const nextPlates: Record<string, string> = {};
      for (const id of employeeIds) nextPlates[id] = notRecorded;
      try {
        const assignments = await employeeTierService.getActiveAssignmentsWithVehicleByEmployees(employeeIds);
        const applyPlate = (row: (typeof assignments)[number]) => {
          const plate = row.vehicles?.plate_number;
          if (row.employee_id && plate && nextPlates[row.employee_id] === notRecorded) {
            nextPlates[row.employee_id] = plate;
          }
        };
        for (const row of assignments) {
          applyPlate(row);
        }
      } catch (error: unknown) {
        logError('[EmployeeTiers] failed to load absconded employee vehicles', error);
      }
      if (active) setPlates(nextPlates);
    };

    void loadPlates();
    return () => { active = false; };
    // candidateKey identifies the set; the array identity changes on every render of tiers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateKey, t]);

  const alerts: AbscondedTierAlert[] = useMemo(
    () => candidates
      .filter(({ employeeId }) => plates[employeeId] !== undefined)
      .map((candidate) => ({ ...candidate, vehiclePlate: plates[candidate.employeeId] })),
    [candidates, plates],
  );

  const visible = !dismissed && alerts.length > 0;

  const openReview = () => setReviewOpen(true);
  const closeReview = () => setReviewOpen(false);
  const dismiss = () => {
    setReviewOpen(false);
    setDismissed(true);
  };

  const confirm = async () => {
    if (alerts.length === 0) return;
    if (!canEdit) {
      toast({ title: t('communicationsPermissionDenied'), description: t('communicationsNoEditPermission'), variant: 'destructive' });
      setReviewOpen(false);
      return;
    }

    const tierIds = alerts.flatMap((alert) => alert.tierIds);
    setUpdating(true);
    try {
      await employeeTierService.updateTiers(tierIds, { delivery_status: STATUS_NOT_DELIVERED });
      toast({ title: t('communicationsUpdated'), description: t('communicationsAbscondedUpdated', { count: tierIds.length }) });
      void refetch().catch((error: unknown) => {
        logError('[EmployeeTiers] refresh after absconded update failed', error);
      });
    } catch (error: unknown) {
      logError('[EmployeeTiers] failed to update absconded tiers', error);
      toast({ title: t('error'), description: t('communicationsAbscondedUpdateError'), variant: 'destructive' });
    } finally {
      setUpdating(false);
      setReviewOpen(false);
    }
  };

  return { alerts, visible, reviewOpen, updating, openReview, closeReview, dismiss, confirm };
}
