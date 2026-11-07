import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, ClipboardList, Clock, RotateCcw, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { calcDuration, type Assignment } from '@modules/vehicles/types/vehicleAssignment';

type VehicleAssignmentTableProps = Readonly<{
  assignments: Assignment[];
  loading: boolean;
  hasActiveFilters: boolean;
  canEdit: boolean;
  canDelete: boolean;
  tableRef: Ref<HTMLTableElement>;
  onResetFilters: () => void;
  onReturn: (assignment: Assignment) => void;
  onEditStartDate: (assignment: Assignment) => void;
  onDelete: (assignment: Assignment) => void;
}>;

type AssignmentRowsProps = Omit<VehicleAssignmentTableProps, 'tableRef'>;

const SkeletonRow = () => (
  <tr className="border-b border-border/30">
    {Array.from({ length: 7 }, (_, index) => `assignment-skeleton-cell-${index}`).map((cellKey) => (
      <td key={cellKey} className="ta-td">
        <Skeleton className="h-4 w-full" />
      </td>
    ))}
  </tr>
);

export function VehicleAssignmentTable({
  assignments,
  loading,
  hasActiveFilters,
  canEdit,
  canDelete,
  tableRef,
  onResetFilters,
  onReturn,
  onEditStartDate,
  onDelete,
}: VehicleAssignmentTableProps) {
  const { t } = useTranslation();
  return (
    <div className="ta-table-wrap">
      <div className="overflow-x-auto">
        <table ref={tableRef} className="data-table w-full ">
          <thead className="ta-thead">
            <tr>
              <th className="ta-th">{t('assignmentVehicle')}</th>
              <th className="ta-th">{t('rider')}</th>
              <th className="table-col-compact ta-th">{t('assignmentStartDate')}</th>
              <th className="table-col-compact ta-th">{t('assignmentReturnDate')}</th>
              <th className="ta-th">{t('assignmentDuration')}</th>
              <th className="table-col-compact ta-th">{t('status')}</th>
              <th className="table-col-compact ta-th">{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            <AssignmentRows
              assignments={assignments}
              loading={loading}
              hasActiveFilters={hasActiveFilters}
              canEdit={canEdit}
              canDelete={canDelete}
              onResetFilters={onResetFilters}
              onReturn={onReturn}
              onEditStartDate={onEditStartDate}
              onDelete={onDelete}
            />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AssignmentRows(props: AssignmentRowsProps) {
  if (props.loading) {
    return Array.from({ length: 5 }, (_, index) => `assignment-skeleton-row-${index}`).map(
      (rowKey) => <SkeletonRow key={rowKey} />,
    );
  }
  if (props.assignments.length === 0) {
    return (
      <EmptyAssignmentsRow
        hasActiveFilters={props.hasActiveFilters}
        onResetFilters={props.onResetFilters}
      />
    );
  }
  return props.assignments.map((assignment) => (
    <AssignmentRow
      key={assignment.id}
      assignment={assignment}
      canEdit={props.canEdit}
      canDelete={props.canDelete}
      onReturn={props.onReturn}
      onEditStartDate={props.onEditStartDate}
      onDelete={props.onDelete}
    />
  ));
}

function EmptyAssignmentsRow({
  hasActiveFilters,
  onResetFilters,
}: Pick<AssignmentRowsProps, 'hasActiveFilters' | 'onResetFilters'>) {
  const { t } = useTranslation();
  return (
    <tr>
      <td colSpan={7} className="ta-td">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <ClipboardList size={40} className="opacity-30" aria-hidden="true" />
          <p className="font-medium">
            {t(hasActiveFilters ? 'assignmentNoMatches' : 'assignmentNoRecords')}
          </p>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
              {t('assignmentClearFilters')}
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function AssignmentRow({
  assignment,
  canEdit,
  canDelete,
  onReturn,
  onEditStartDate,
  onDelete,
}: Readonly<{
  assignment: Assignment;
  canEdit: boolean;
  canDelete: boolean;
  onReturn: (assignment: Assignment) => void;
  onEditStartDate: (assignment: Assignment) => void;
  onDelete: (assignment: Assignment) => void;
}>) {
  const { t } = useTranslation();
  const isActive = !assignment.returned_at;
  return (
    <tr
      className={`border-b border-border/30 hover:bg-muted/20 transition-colors ${isActive ? 'bg-primary/2' : ''}`}
    >
      <td className="ta-td">
        <span className="font-bold font-mono text-foreground whitespace-nowrap">
          {assignmentVehicleLabel(assignment)}
        </span>
      </td>
      <td className="ta-td">
        <span className="text-sm font-medium text-foreground whitespace-nowrap">
          {assignmentEmployeeLabel(assignment)}
        </span>
      </td>
      <td className="ta-td text-muted-foreground">
        {renderDate(assignment.start_at, assignment.start_date)}
      </td>
      <td className="ta-td text-muted-foreground">
        {assignment.returned_at ? (
          renderDate(assignment.returned_at)
        ) : (
          <span className="text-primary font-medium flex items-center gap-1">
            <Clock size={11} aria-hidden="true" /> {t('assignmentOngoing')}
          </span>
        )}
      </td>
      <td className="ta-td text-muted-foreground">
        {calcDuration(assignment.start_at, assignment.returned_at, (count, unit) =>
          t(unit === 'day' ? 'assignmentDurationDays' : 'assignmentDurationHours', { count }),
        )}
      </td>
      <td className="ta-td">
        {isActive ? (
          <span className="badge-warning">{t('assignmentInUse')}</span>
        ) : (
          <span className="badge-success">{t('assignmentReturned')}</span>
        )}
      </td>
      <AssignmentActions
        assignment={assignment}
        canEdit={canEdit}
        canDelete={canDelete}
        onReturn={onReturn}
        onEditStartDate={onEditStartDate}
        onDelete={onDelete}
      />
    </tr>
  );
}

function renderDate(value: string | null, fallback = '—') {
  if (!value) return fallback;
  const date = new Date(value);
  return (
    <div>
      <div>{format(date, 'yyyy-MM-dd')}</div>
      <div className="text-muted-foreground/60">{format(date, 'HH:mm')}</div>
    </div>
  );
}

function AssignmentActions({
  assignment,
  canEdit,
  canDelete,
  onReturn,
  onEditStartDate,
  onDelete,
}: Readonly<{
  assignment: Assignment;
  canEdit: boolean;
  canDelete: boolean;
  onReturn: (assignment: Assignment) => void;
  onEditStartDate: (assignment: Assignment) => void;
  onDelete: (assignment: Assignment) => void;
}>) {
  const { t } = useTranslation();
  const isActive = !assignment.returned_at;
  const plate = assignmentPlate(assignment);
  const canReturn = isActive && canEdit;
  return (
    <td className="ta-td">
      <div className="flex items-center gap-1.5">
        {canReturn && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1 h-7 text-xs"
            onClick={() => onReturn(assignment)}
          >
            <RotateCcw size={12} aria-hidden="true" /> {t('assignmentRecordReturn')}
          </Button>
        )}
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1 h-7 w-7 p-0"
            onClick={() => onEditStartDate(assignment)}
            title={t('assignmentEditStartDate')}
            aria-label={t('assignmentEditStartDateNamed', { plate })}
          >
            <Calendar size={12} aria-hidden="true" />
          </Button>
        )}
        {canDelete && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1 h-7 w-7 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => onDelete(assignment)}
            title={t('assignmentDelete')}
            aria-label={t('assignmentDeleteNamed', { plate })}
          >
            <Trash2 size={12} className="text-destructive" aria-hidden="true" />
          </Button>
        )}
      </div>
    </td>
  );
}

function assignmentPlate(assignment: Assignment): string {
  return assignment.vehicles?.plate_number ?? '';
}

function assignmentVehicleLabel(assignment: Assignment): string {
  return assignment.vehicles?.plate_number || '—';
}

function assignmentEmployeeLabel(assignment: Assignment): string {
  return assignment.employees?.name || '—';
}
