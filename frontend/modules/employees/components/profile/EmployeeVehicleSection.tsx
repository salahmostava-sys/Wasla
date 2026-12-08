import { Bike } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import type { ProfileVehicleAssignment } from './employeeProfile.types';

/** An assignment is open until the vehicle is returned or the assignment ends. */
export const isOpenAssignment = (assignment: ProfileVehicleAssignment) => !assignment.end_date && !assignment.returned_at;

export const vehicleLabel = (assignment: ProfileVehicleAssignment) =>
  [assignment.vehicles?.plate_number, assignment.vehicles?.brand].filter(Boolean).join(' · ');

/** Vehicle hand-over history, newest first. */
export function EmployeeVehicleSection({ assignments, loading }: Readonly<{ assignments: ProfileVehicleAssignment[]; loading: boolean }>) {
  const { t } = useTranslation();
  if (!loading && assignments.length === 0) {
    return (
      <TableStatusPanel status="empty" icon={<Bike aria-hidden className="size-5" />} title={t('noVehicleAssigned')} className="ds-section py-12" />
    );
  }
  return (
    <section className="ds-section divide-y divide-border/60" aria-label={t('profileTabVehicle')}>
      {assignments.map((assignment) => (
        <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <span className="font-semibold text-foreground" dir="auto">{vehicleLabel(assignment) || '—'}</span>
          <span className="text-sm text-muted-foreground" dir="ltr">
            {assignment.start_date} → {assignment.end_date ?? assignment.returned_at ?? t('current')}
          </span>
        </div>
      ))}
    </section>
  );
}
