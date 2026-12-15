import { runSafe } from '@shared/lib/logger';
import type { VehicleInventoryRow } from '@services/vehicleReportService';
import { useTranslation } from 'react-i18next';

import { Suspense, lazy, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bike } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { VEHICLES_QUERY_MAX_ROWS } from '@services/vehicleService';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useMotorcyclesData } from '@shared/hooks/useMotorcyclesData';
import { ColumnFilterPopover } from '@shared/components/table/ColumnFilterPopover';
import {
  isActiveVehicleColumnFilter,
  type VehicleColumnFilters,
} from '@modules/vehicles/lib/vehicleFilters';
import { useMotorcycleTableView } from '@modules/vehicles/hooks/useMotorcycleTableView';
import { useMotorcycleInventoryController } from '@modules/vehicles/hooks/useMotorcycleInventoryController';
import { useMotorcycleFileActions } from '@modules/vehicles/hooks/useMotorcycleFileActions';
import { MotorcycleInventorySummary } from '@modules/vehicles/components/MotorcycleInventorySummary';
import {
  MotorcycleFileFeedback,
  MotorcycleFiltersToolbar,
  MotorcyclePageHeader,
  VehicleQueryLimitNotice,
} from '@modules/vehicles/components/MotorcyclePageSections';
import { MotorcycleInventoryRowProps, MotorcycleInventoryRow } from '@modules/vehicles/components/MotorcycleInventoryRow';
import { MotorcyclePrintTable } from '@modules/vehicles/components/MotorcyclePrintTable';
import { VehicleColumnFilterControl } from '@modules/vehicles/components/VehicleColumnFilterControl';

const loadVehicleFormModal = () => import('@modules/vehicles/components/VehicleFormModal');

const LazyVehicleFormModal = lazy(() =>
  loadVehicleFormModal().then((module) => ({ default: module.VehicleFormModal })),
);

const prefetchVehicleFormModal = () => {
  runSafe(loadVehicleFormModal(), 'MotorcyclesPage.loadVehicleFormModal');
};

const loadVehicleDetailsModal = () => import('@modules/vehicles/components/VehicleDetailsModal');

const LazyVehicleDetailsModal = lazy(() =>
  loadVehicleDetailsModal().then((module) => ({ default: module.VehicleDetailsModal })),
);

const VEHICLE_TABLE_COLUMNS: Array<{
  key: keyof VehicleColumnFilters;
  label: string;
  width: number;
}> = [
  { key: 'plate', label: 'pageUiPlateNumber', width: 132 },
  { key: 'rider', label: 'pageUiRider', width: 176 },
  { key: 'chip', label: 'pageUiFuelChipStatus', width: 112 },
  { key: 'status', label: 'pageUiMotorcycleStatus', width: 112 },
  { key: 'brandModel', label: 'pageUiBrandModel', width: 136 },
  { key: 'year', label: 'pageUiYear', width: 80 },
  { key: 'serialNumber', label: 'pageUiSerialNumber', width: 112 },
  { key: 'chassisNumber', label: 'pageUiChassisNumber', width: 176 },
  { key: 'insuranceExpiry', label: 'pageUiInsuranceColumn', width: 104 },
  { key: 'registrationExpiry', label: 'pageUiRegistrationColumn', width: 104 },
  { key: 'authorizationExpiry', label: 'pageUiAuthorizationColumn', width: 104 },
  { key: 'minimumMaintenanceCost', label: 'pageUiMaintenanceCost', width: 96 },
  { key: 'rental', label: 'pageUiRentalColumn', width: 136 },
];

// ─── Main Component ───────────────────────────────────────────────────────────
const Motorcycles = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t: tr, i18n } = useTranslation();
  const { toast } = useToast();
  const { permissions } = usePermissions('vehicles');
  const {
    data: vehiclesData = [],
    isLoading: loading,
    error: vehiclesError,
    refetch: refetchVehicles,
  } = useMotorcyclesData();
  const inventory = useMotorcycleInventoryController({
    vehicles: vehiclesData,
    canEdit: permissions.can_edit,
    refetch: refetchVehicles,
    prefetchForm: prefetchVehicleFormModal,
  });
  const {
    rows: data,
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
    updateVehicle: handleQuickVehicleUpdate,
  } = inventory;
  const selectedVehicleId = searchParams.get('vehicle');
  useEffect(() => {
    if (!selectedVehicleId) return;
    const selectedVehicle = vehiclesData.find((vehicle) => vehicle.id === selectedVehicleId);
    if (selectedVehicle) setDetailsVehicle(selectedVehicle);
  }, [selectedVehicleId, vehiclesData, setDetailsVehicle]);

  const closeVehicleDetails = () => {
    setDetailsVehicle(null);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('vehicle');
      return next;
    }, { replace: true });
  };
  const {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    columnFilters,
    updateColumnFilter,
    filteredRows: filtered,
    stats,
    hasActiveFilters,
    resetFilters: resetTableFilters,
  } = useMotorcycleTableView(data);

  useEffect(() => {
    if (!vehiclesError) return;
    const message =
      vehiclesError instanceof Error ? vehiclesError.message : tr('pageUiVehicleUnexpectedError');
    toast({ title: tr('pageUiLoadError'), description: message, variant: 'destructive' });
  }, [vehiclesError, toast, tr]);

  const {
    hint: fileIoHint,
    tableRef,
    downloadTemplate: handleTemplate,
    exportExcel: handleExport,
    importFile: importMotorcycleFile,
    printTable: handlePrint,
  } = useMotorcycleFileActions({
    rows: filtered,
    refetch: refetchVehicles,
  });

  function renderVehicleDeletion() {
    return (
      <AlertDialogContent dir={i18n.dir()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{tr('pageUiConfirmDelete')}</AlertDialogTitle>
          <AlertDialogDescription>
            {tr('pageUiDeleteVehicleQuestion', { plate: deleteVehicle?.plate_number })}{' '}
            {tr('pageUiIrreversible')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tr('pageUiCancel')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirmDeleteVehicle}
            disabled={deletingVehicle}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deletingVehicle ? tr('pageUiDeletingVehicle') : tr('pageUiDelete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    );
  }

  return (
    <div className="ds-page ds-page-stack vehicles-page" dir={i18n.dir()}>
      <MotorcyclePageHeader
        canEdit={permissions.can_edit}
        onExport={handleExport}
        onDownloadTemplate={handleTemplate}
        onImportFile={importMotorcycleFile}
        onPrint={handlePrint}
        onAdd={openCreateForm}
        onWarmForm={prefetchVehicleFormModal}
      />

      <MotorcycleInventorySummary summary={stats} loading={loading} />

      <MotorcycleFiltersToolbar
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        type={typeFilter}
        onTypeChange={setTypeFilter}
        hasActiveFilters={hasActiveFilters}
        onReset={resetTableFilters}
        visibleCount={filtered.length}
        totalCount={data.length}
      />
      <MotorcycleFileFeedback hint={fileIoHint} />
      <VehicleQueryLimitNotice count={data.length} limit={VEHICLES_QUERY_MAX_ROWS} />

      {/* Table & Row-based View */}
      <div className="ta-table-wrap">
        <MotorcycleInventoryContent
          loading={loading}
          filtered={filtered}
          hasActiveFilters={hasActiveFilters}
          resetTableFilters={resetTableFilters}
          columnFilters={columnFilters}
          updateColumnFilter={updateColumnFilter}
          permissions={permissions}
          updatingVehicleId={updatingVehicleId}
          handleQuickVehicleUpdate={handleQuickVehicleUpdate}
          openEditForm={openEditForm}
          setDetailsVehicle={setDetailsVehicle}
          setDeleteVehicle={setDeleteVehicle}
        />

        {/* Hidden Table for Printing */}
        <MotorcyclePrintTable filtered={filtered} tableRef={tableRef} />
      </div>

      {showForm && (
        <Suspense fallback={null}>
          <LazyVehicleFormModal
            open={showForm}
            onClose={closeForm}
            onSaved={() => refetchVehicles().catch(() => {})}
            editVehicle={editVehicle}
          />
        </Suspense>
      )}

      {detailsVehicle && (
        <Suspense fallback={null}>
          <LazyVehicleDetailsModal
            vehicle={detailsVehicle}
            canEdit={permissions.can_edit}
            canDelete={permissions.can_delete}
            onClose={closeVehicleDetails}
          />
        </Suspense>
      )}

      <AlertDialog
        open={Boolean(deleteVehicle)}
        onOpenChange={(open) => {
          if (!open) setDeleteVehicle(null);
        }}
      >
        {renderVehicleDeletion()}
      </AlertDialog>
    </div>
  );
};

export default Motorcycles;

function MotorcycleInventoryHeader({
  columnFilters,
  updateColumnFilter,
}: Readonly<
  Pick<ReturnType<typeof useMotorcycleTableView>, 'columnFilters' | 'updateColumnFilter'>
>) {
  const { t: tr } = useTranslation();
  return (
    <thead className="bg-muted/70">
      <tr className="border-b border-border/60">
        {VEHICLE_TABLE_COLUMNS.map((column) => {
          const filterValue = columnFilters[column.key];
          return (
            <th key={column.key} className="table-col-compact ta-th text-center">
              <div className="th-centered-control min-h-11">
                <span className={`${column.key === 'status' ? 'whitespace-nowrap' : 'whitespace-normal'} text-xs leading-4`}>{tr(column.label)}</span>
                <ColumnFilterPopover
                  label={tr(column.label)}
                  active={isActiveVehicleColumnFilter(filterValue)}
                  onClear={() =>
                    updateColumnFilter(
                      column.key,
                      column.key === 'chip' || column.key === 'status' || column.key === 'rental'
                        ? 'all'
                        : '',
                    )
                  }
                >
                  <VehicleColumnFilterControl
                    filterKey={column.key}
                    filters={columnFilters}
                    onChange={updateColumnFilter}
                  />
                </ColumnFilterPopover>
              </div>
            </th>
          );
        })}
        <th className="ta-th w-14 text-center">
          <span className="sr-only">{tr('pageUiActions')}</span>
        </th>
      </tr>
    </thead>
  );
}

function MotorcycleInventoryContent({
  loading,
  filtered,
  hasActiveFilters,
  resetTableFilters,
  columnFilters,
  updateColumnFilter,
  permissions,
  updatingVehicleId,
  handleQuickVehicleUpdate,
  openEditForm,
  setDetailsVehicle,
  setDeleteVehicle,
}: Readonly<
  Omit<MotorcycleInventoryRowProps, 'v'> &
    Pick<
      ReturnType<typeof useMotorcycleTableView>,
      'hasActiveFilters' | 'columnFilters' | 'updateColumnFilter'
    > & { filtered: VehicleInventoryRow[]; loading: boolean; resetTableFilters: () => void }
>) {
  if (loading) {
    return (
      <div className="space-y-3">
        {['loading-1', 'loading-2', 'loading-3', 'loading-4', 'loading-5'].map((key) => (
          <Skeleton key={key} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  if (filtered.length === 0) {
    return (
      <MotorcycleInventoryEmpty
        hasActiveFilters={hasActiveFilters}
        resetTableFilters={resetTableFilters}
      />
    );
  }
  return (
    <div className="relative overflow-x-auto bg-card">
      <table className="vehicles-table table-fixed text-sm" style={{ minWidth: '100%', width: VEHICLE_TABLE_COLUMNS.reduce((width, column) => width + column.width, 56) }}>
        <colgroup>
          {VEHICLE_TABLE_COLUMNS.map((column) => (
            <col key={column.key} style={{ width: column.width }} />
          ))}
          <col className="w-14" />
        </colgroup>
        <MotorcycleInventoryHeader
          columnFilters={columnFilters}
          updateColumnFilter={updateColumnFilter}
        />
        <tbody>
          {filtered.map((v) => (
            <MotorcycleInventoryRow
              key={v.id}
              v={v}
              permissions={permissions}
              updatingVehicleId={updatingVehicleId}
              handleQuickVehicleUpdate={handleQuickVehicleUpdate}
              openEditForm={openEditForm}
              setDetailsVehicle={setDetailsVehicle}
              setDeleteVehicle={setDeleteVehicle}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MotorcycleInventoryEmpty({
  hasActiveFilters,
  resetTableFilters,
}: Readonly<{ hasActiveFilters: boolean; resetTableFilters: () => void }>) {
  const { t: tr } = useTranslation();
  return (
    <div className="text-center py-16 text-muted-foreground bg-card border border-border/60 rounded-xl">
      <Bike size={40} className="mx-auto mb-3 opacity-30" />
      <p className="font-semibold">
        {hasActiveFilters ? tr('pageUiNoMatching') : tr('pageUiNoVehicles')}
      </p>
      <p className="text-xs">
        {hasActiveFilters ? tr('pageUiChangeVehicleFilters') : tr('pageUiAddVehicleHint')}
      </p>
      {hasActiveFilters && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={resetTableFilters}
        >
          {tr('pageUiClearFilters')}
        </Button>
      )}
    </div>
  );
}
