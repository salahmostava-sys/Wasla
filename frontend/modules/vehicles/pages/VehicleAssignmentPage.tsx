import { logError } from '@shared/lib/logger';
import { useTranslation } from 'react-i18next';
import { formatStandardDateTime } from '@shared/lib/formatters';

import { useState, useEffect, useRef } from 'react';
import {
  Search,
  Plus,
  RotateCcw,
  ClipboardList,
  CheckCircle,
  Bike,
  KeyRound,
  Calendar,
  type LucideIcon,
} from 'lucide-react';
import {
  TableToolbar,
  TableToolbarGroup,
  TableToolbarPrimary,
  TableToolbarSummary,
} from '@shared/components/table/TableToolbar';
import { Input } from '@shared/components/ui/input';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { Button } from '@shared/components/ui/button';
import { VEHICLES_QUERY_MAX_ROWS } from '@services/vehicleService';
import { useToast } from '@shared/hooks/use-toast';
import { downloadAoaWorkbook, downloadJsonWorkbook } from '@shared/lib/xlsx';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { format } from 'date-fns';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useVehicleAssignmentData } from '@shared/hooks/useVehicleAssignmentData';
import { printHtmlTable } from '@shared/lib/printTable';
import { useUrlParamState } from '@shared/hooks/useUrlParamState';

import { AssignmentFormModal } from '@modules/vehicles/components/AssignmentFormModal';
import {
  RentalAssignmentDialog,
  ReturnRentalAssignmentDialog,
} from '@modules/vehicles/components/RentalAssignmentDialog';
import { VehicleAssignmentTable } from '@modules/vehicles/components/VehicleAssignmentTable';
import {
  BulkStartDateModal,
  DeleteAssignmentModal,
  EditStartDateModal,
  ReturnModal,
} from '@modules/vehicles/components/AssignmentRecordModals';
import {
  isAssignmentStatusFilter,
  type Assignment,
  type AssignmentStatusFilter,
  type Employee,
  type RentalAssignment,
  type Vehicle,
} from '@modules/vehicles/types/vehicleAssignment';
import { getAvailableVehicles } from '@modules/vehicles/lib/vehicleAvailability';

const VehicleAssignment = () => {
  const { t: tr, i18n } = useTranslation();
  const { toast } = useToast();
  const { permissions } = usePermissions('vehicle_assignment');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const {
    data: assignmentData,
    isLoading: loading,
    error: assignmentError,
    refetch: refetchAssignmentData,
  } = useVehicleAssignmentData();
  const [search, setSearch] = useUrlParamState('search');
  const [statusParam, setStatusParam] = useUrlParamState('status', 'all');
  const showActive = assignmentStatusFilter(statusParam);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showRentalModal, setShowRentalModal] = useState(false);
  const [returnRental, setReturnRental] = useState<RentalAssignment | null>(null);
  const [returnAssignment, setReturnAssignment] = useState<Assignment | null>(null);
  const [deleteAssignmentTarget, setDeleteAssignmentTarget] = useState<Assignment | null>(null);
  const [editStartDateTarget, setEditStartDateTarget] = useState<Assignment | null>(null);
  const [bulkStartDateOpen, setBulkStartDateOpen] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);

  // Local state mirrors React Query data — kept because freeVehicles, stats, and filtered
  // derive from these arrays, and the assignment/return modals use them for display.
  useEffect(() => {
    if (!assignmentData) return;
    setAssignments(assignmentData.assignments);
    setVehicles(assignmentData.vehicles);
    setEmployees(assignmentData.employees);
  }, [assignmentData]);

  useEffect(() => {
    if (!assignmentError) return;
    const message =
      assignmentError instanceof Error ? assignmentError.message : tr('pageUiDataUnexpectedError');
    toast({ title: tr('pageUiDataLoadingError'), description: message, variant: 'destructive' });
  }, [assignmentError, toast, tr]);

  const rentalAssignments = currentRentalAssignments(assignmentData);

  // Vehicles that are TRULY free:
  // 1. Status must be 'active'
  // 2. Must NOT have any active (non-returned) assignment
  const freeVehicles = getAvailableVehicles(vehicles, assignments, rentalAssignments);

  // All vehicles grouped by availability for the stats
  const stats = {
    total: assignments.length,
    active: assignments.filter((a) => !a.returned_at).length,
    returned: assignments.filter((a) => Boolean(a.returned_at)).length,
    free: freeVehicles.length,
  };

  const filtered = assignments.filter((a) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      (a.vehicles?.plate_number ?? '').toLowerCase().includes(q) ||
      (a.employees?.name ?? '').toLowerCase().includes(q);
    const isReturned = Boolean(a.returned_at);
    const matchStatus =
      showActive === 'all' ||
      (showActive === 'active' && !isReturned) ||
      (showActive === 'returned' && isReturned);
    return matchSearch && matchStatus;
  });
  const hasActiveFilters = Boolean(search.trim() || showActive !== 'all');
  const resetFilters = () => {
    setSearch('');
    setStatusParam('all');
  };

  const handlePrint = () => {
    const table = tableRef.current;
    if (!table) return;
    // Use printHtmlTable utility for safe printing instead of writing raw HTML to a new window
    // This avoids XSS potential from string-interpolating data into document.write
    printHtmlTable(table, {
      title: tr('pageUiAssignmentLog'),
      subtitle: tr('pageUiAssignmentPrintSubtitle', {
        count: filtered.length,
        date: formatStandardDateTime(),
      }),
    });
  };

  const handleTemplate = async () => {
    const headers = [
      'رقم اللوحة',
      'نوع المركبة',
      'اسم المندوب',
      'تاريخ الاستلام',
      'تاريخ الإعادة',
      'السبب',
      'ملاحظات',
    ];
    const rows = filtered.map((assignment) => [
      assignment.vehicles?.plate_number ?? '',
      assignment.vehicles?.type === 'motorcycle' ? 'دباب' : 'سيارة',
      assignment.employees?.name ?? '',
      assignment.start_at ? format(new Date(assignment.start_at), 'yyyy-MM-dd HH:mm') : '',
      assignment.returned_at ? format(new Date(assignment.returned_at), 'yyyy-MM-dd HH:mm') : '',
      assignment.reason ?? '',
      assignment.notes ?? '',
    ]);
    await downloadAoaWorkbook([headers, ...rows], {
      sheetName: 'قالب',
      fileName: 'template_vehicle_assignment.xlsx',
    });
  };

  return (
    <div className="space-y-4" dir={i18n.dir()}>
      <PageHeader
        breadcrumbs={[tr('pageUiOperations'), tr('pageUiAssignmentLog')]}
        breadcrumbLabel={tr('pageUiBreadcrumb')}
        title={tr('pageUiAssignmentLog')}
        actions={
          <VehicleAssignmentActions
            canEdit={permissions.can_edit}
            filtered={filtered}
            setShowAssignModal={setShowAssignModal}
            setShowRentalModal={setShowRentalModal}
            setBulkStartDateOpen={setBulkStartDateOpen}
            handleTemplate={handleTemplate}
            handlePrint={handlePrint}
          />
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        {(
          [
            {
              label: tr('pageUiTotalRecords'),
              value: stats.total,
              icon: ClipboardList,
              cls: 'text-foreground',
            },
            { label: tr('pageUiInUse'), value: stats.active, icon: KeyRound, cls: 'text-primary' },
            {
              label: tr('pageUiReturned'),
              value: stats.returned,
              icon: CheckCircle,
              cls: 'text-success',
            },
            { label: tr('pageUiFreeVehicles'), value: stats.free, icon: Bike, cls: 'text-success' },
          ] as { label: string; value: number; icon: LucideIcon; cls: string }[]
        ).map((s) => (
          <div key={s.label} className="bg-card border border-border p-4 rounded-lg">
            <div className="flex items-center gap-2 mb-1">
              <s.icon size={18} className={s.cls} aria-hidden />
              <span className="text-xs text-muted-foreground">{s.label}</span>
            </div>
            <p className={`text-2xl font-black font-mono tabular-nums ${s.cls}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {(assignments.length >= VEHICLES_QUERY_MAX_ROWS ||
        vehicles.length >= VEHICLES_QUERY_MAX_ROWS) && (
        <p className="text-xs text-foreground bg-warning/12 border border-warning/30 rounded-lg px-3 py-2">
          {tr('pageUiAssignmentLimit', { limit: VEHICLES_QUERY_MAX_ROWS.toLocaleString('en-US') })}
        </p>
      )}

      {/* Free vehicles rule banner */}
      <div className="flex items-center gap-2 p-3 bg-primary/5 border border-primary/20 rounded-xl text-sm">
        <CheckCircle size={16} className="text-primary flex-shrink-0" />
        <span className="text-muted-foreground">{tr('pageUiAssignmentAvailability')}</span>
      </div>

      {/* Filters */}
      <TableToolbar ariaLabel={tr('pageUiAssignmentToolbar')}>
        <TableToolbarPrimary className="relative w-full sm:w-72 md:w-80">
          <Search
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label={tr('pageUiSearchAssignments')}
            placeholder={tr('pageUiAssignmentSearchPlaceholder')}
            className="h-9 ps-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </TableToolbarPrimary>
        <TableToolbarGroup className="gap-1 rounded-lg bg-[var(--ds-field-bg)] border border-[var(--ds-field-border)] p-1">
          {[
            { key: 'all', label: tr('pageUiAll') },
            { key: 'active', label: tr('pageUiInUse') },
            { key: 'returned', label: tr('pageUiReturned') },
          ].map((opt) => (
            <Button
              variant="ghost"
              type="button"
              key={opt.key}
              onClick={() => setStatusParam(opt.key)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${showActive === opt.key ? 'bg-card shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {opt.label}
            </Button>
          ))}
        </TableToolbarGroup>
        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={resetFilters}
          >
            <RotateCcw size={14} /> {tr('pageUiClearFilters')}
          </Button>
        )}
        <TableToolbarSummary>
          {tr('pageUiRecordCount', {
            visible: filtered.length.toLocaleString('en-US'),
            total: assignments.length.toLocaleString('en-US'),
          })}
        </TableToolbarSummary>
      </TableToolbar>

      <VehicleAssignmentTable
        assignments={filtered}
        loading={loading}
        hasActiveFilters={hasActiveFilters}
        canEdit={permissions.can_edit}
        canDelete={permissions.can_delete}
        tableRef={tableRef}
        onResetFilters={resetFilters}
        onReturn={setReturnAssignment}
        onEditStartDate={setEditStartDateTarget}
        onDelete={setDeleteAssignmentTarget}
      />

      <AssignmentFormModal
        open={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        freeVehicles={freeVehicles}
        employees={employees}
      />

      <VehicleRentalAssignmentLog
        rentalAssignments={rentalAssignments}
        canEdit={permissions.can_edit}
        setReturnRental={setReturnRental}
      />
      <RentalAssignmentDialog
        open={showRentalModal}
        onClose={() => setShowRentalModal(false)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        vehicles={freeVehicles}
      />
      <ReturnRentalAssignmentDialog
        rental={returnRental}
        onClose={() => setReturnRental(null)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
      />
      <ReturnModal
        open={!!returnAssignment}
        onClose={() => setReturnAssignment(null)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        assignment={returnAssignment}
      />
      <DeleteAssignmentModal
        open={!!deleteAssignmentTarget}
        onClose={() => setDeleteAssignmentTarget(null)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        assignment={deleteAssignmentTarget}
      />
      <EditStartDateModal
        open={!!editStartDateTarget}
        onClose={() => setEditStartDateTarget(null)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        assignment={editStartDateTarget}
      />
      <BulkStartDateModal
        open={bulkStartDateOpen}
        onClose={() => setBulkStartDateOpen(false)}
        onSaved={() =>
          refetchAssignmentData().catch((error) => logError('[Data] refresh failed', error))
        }
        assignments={filtered}
      />
    </div>
  );
};

export default VehicleAssignment;

function VehicleRentalAssignmentLog({
  rentalAssignments,
  canEdit,
  setReturnRental,
}: Readonly<{
  rentalAssignments: RentalAssignment[];
  canEdit: boolean;
  setReturnRental: (value: RentalAssignment | null) => void;
}>) {
  const { t: tr } = useTranslation();
  return (
    <section className="rounded-lg border bg-card p-4" aria-label={tr('pageUiRentalLog')}>
      <h2 className="mb-3 font-semibold">{tr('pageUiRentalLog')}</h2>
      {rentalAssignments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('pageUiNoRentals')}</p>
      ) : (
        <div className="space-y-2">
          {rentalAssignments.map((rental) => (
            <div
              key={rental.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm"
            >
              <span className="font-mono font-semibold">
                {rental.vehicles?.plate_number ?? '—'}
              </span>
              <span>{rental.lessor_name}</span>
              <span className="text-muted-foreground">
                {rental.start_date} — {rental.end_date ?? tr('pageUiOngoing')}
              </span>
              {!rental.end_date && canEdit && (
                <Button size="sm" variant="outline" onClick={() => setReturnRental(rental)}>
                  {tr('pageUiReturnMotorcycle')}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function VehicleAssignmentActions({
  canEdit,
  filtered,
  setShowAssignModal,
  setShowRentalModal,
  setBulkStartDateOpen,
  handleTemplate,
  handlePrint,
}: Readonly<{
  canEdit: boolean;
  filtered: Assignment[];
  setShowAssignModal: (value: boolean) => void;
  setShowRentalModal: (value: boolean) => void;
  setBulkStartDateOpen: (value: boolean) => void;
  handleTemplate: () => Promise<void>;
  handlePrint: () => void;
}>) {
  const { t: tr } = useTranslation();
  return (
    <>
      {canEdit && (
        <>
          <Button className="gap-2" onClick={() => setShowAssignModal(true)}>
            <Plus size={16} aria-hidden="true" /> {tr('pageUiNewAssignment')}
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => setShowRentalModal(true)}>
            <KeyRound size={16} aria-hidden="true" /> {tr('pageUiNewRental')}
          </Button>
        </>
      )}
      {canEdit && filtered.length > 0 && (
        <Button
          variant="outline"
          className="gap-2"
          onClick={() => setBulkStartDateOpen(true)}
          title={tr('pageUiBulkStartDateHint')}
        >
          <Calendar size={16} aria-hidden="true" />{' '}
          {tr('pageUiBulkStartDate', { count: filtered.length })}
        </Button>
      )}
      <FileActionsMenu
        onExport={async () => {
          const rows = filtered.map(assignmentExportRow);
          await downloadJsonWorkbook(rows, {
            sheetName: 'سجل تسليم المركبات',
            fileName: `سجل_تسليم_المركبات_${format(new Date(), 'yyyy-MM-dd')}.xlsx`,
          });
        }}
        onDownloadTemplate={handleTemplate}
        onPrint={handlePrint}
      />
    </>
  );
}

function assignmentStatusFilter(value: string): AssignmentStatusFilter {
  return isAssignmentStatusFilter(value) ? value : 'all';
}

function currentRentalAssignments(
  data: ReturnType<typeof useVehicleAssignmentData>['data'],
): RentalAssignment[] {
  return data?.rentalAssignments ?? [];
}

function assignmentExportDate(value: string | null): string {
  return value ? format(new Date(value), 'yyyy-MM-dd HH:mm') : '';
}

function assignmentExportVehicle(vehicle: Assignment['vehicles']) {
  return {
    المركبة: vehicle?.plate_number ?? '',
    النوع: vehicle?.type === 'motorcycle' ? 'دباب' : 'سيارة',
  };
}

function assignmentExportRow(assignment: Assignment) {
  return {
    ...assignmentExportVehicle(assignment.vehicles),
    المندوب: assignmentExportEmployee(assignment.employees),
    'تاريخ الاستلام': assignmentExportDate(assignment.start_at),
    'تاريخ الإعادة': assignmentExportDate(assignment.returned_at),
    الحالة: assignment.returned_at ? 'تم الإعادة' : 'قيد الاستخدام',
    السبب: assignment.reason ?? '',
    ملاحظات: assignment.notes ?? '',
  };
}

function assignmentExportEmployee(employee: Assignment['employees']): string {
  return employee?.name ?? '';
}
