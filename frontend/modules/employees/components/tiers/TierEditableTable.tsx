import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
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
import { TableActions, type TableActionsProps } from '@shared/components/table/TableActions';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { SkeletonTableRows } from '@shared/components/ui/skeleton';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { ThSort } from '@modules/employees/components/tiers/TierComponents';
import { TierFormDialog } from '@modules/employees/components/tiers/TierFormDialog';
import { TierEmptyState } from '@modules/employees/components/tiers/TierPageSections';
import type { TierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import {
  STATUS_DELIVERED,
  type AppRow,
  type Employee,
  type SortDir,
  type TierRow,
} from '@modules/employees/types/tier.types';

interface TierEditableTableProps {
  loading: boolean;
  rows: TierRow[];
  employees: Employee[];
  allEmployees?: Employee[];
  apps: AppRow[];
  sortField: string | null;
  sortDir: SortDir;
  onSort: (field: string) => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  canEdit: boolean;
  canDelete: boolean;
  editor: TierRowEditor;
  fileActionsLoading?: boolean;
  onDownloadTemplate?: TableActionsProps['onDownloadTemplate'];
  onImportFile?: TableActionsProps['onImportFile'];
  onExport?: TableActionsProps['onExport'];
  onPrint?: TableActionsProps['onPrint'];
}

function TierColumns() {
  return (
    <colgroup>
      <col className="w-32" />
      <col className="w-40" />
      <col className="w-44" />
      <col className="w-36" />
      <col className="w-32" />
      <col className="w-48" />
      <col className="w-44" />
    </colgroup>
  );
}

function TierTableHead({ sortField, sortDir, onSort }: Readonly<Pick<TierEditableTableProps, 'sortField' | 'sortDir' | 'onSort'>>) {
  const { t } = useTranslation();
  return (
    <thead className="bg-muted/40">
      <tr>
        <ThSort field="sim_number" label={t('communicationsSimCol')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="employee_name" label={t('communicationsRider')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="package_type" label={t('communicationsPackageCol')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="delivery_status" label={t('communicationsStatus')} className="text-center" sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="renewal_date" label={t('communicationsRenewalDate')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <th scope="col" className="ta-th border-b border-border/50">{t('communicationsNotesCol')}</th>
        <th scope="col" className="ta-th border-b border-border/50 text-center">{t('communicationsActionsCol')}</th>
      </tr>
    </thead>
  );
}

function TierStatusBadge({ delivered, isAbsconded }: Readonly<{ delivered: boolean; isAbsconded: boolean }>) {
  const { t } = useTranslation();
  if (delivered && isAbsconded) {
    return (
      <Badge variant="outline" className="rounded-full border-transparent bg-destructive/10 px-3 py-0.5 text-xs font-semibold text-destructive">
        {t('communicationsAbscondedRecover')}
      </Badge>
    );
  }
  if (delivered) {
    return (
      <Badge variant="outline" className="rounded-full border-transparent bg-success/10 px-3 py-0.5 text-xs font-semibold text-success">
        {t('communicationsDelivered')}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="rounded-full border-transparent bg-warning/10 px-3 py-0.5 text-xs font-semibold text-warning">
      {t('communicationsNotDelivered')}
    </Badge>
  );
}

function TierDeleteDialog({ tier, onClose, onConfirm }: Readonly<{
  tier: TierRow | null;
  onClose: () => void;
  onConfirm: (tier: TierRow) => void;
}>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={Boolean(tier)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('communicationsDeleteTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('communicationsDeleteDescription', { sim: tier?.sim_number || '—' })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => { if (tier) onConfirm(tier); }}
          >
            {t('confirmDelete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TierCardHeader(props: Readonly<{
  search: string;
  onSearchChange?: (value: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  canEdit: boolean;
  addingRow: boolean;
  onAdd: () => void;
  loading: boolean;
  fileActionsLoading: boolean;
  onDownloadTemplate?: TableActionsProps['onDownloadTemplate'];
  onImportFile?: TableActionsProps['onImportFile'];
  onExport?: TableActionsProps['onExport'];
  onPrint?: TableActionsProps['onPrint'];
}>) {
  const { t } = useTranslation();
  const { onDownloadTemplate, onImportFile, onExport, onPrint } = props;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 sm:px-5 sm:py-4">
      <div className="min-w-0">
        <h1 className="text-base font-bold text-foreground sm:text-lg">{t('communicationsSimsTitle')}</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('communicationsInlineEditHint')}</p>
      </div>

      <div
        role="group"
        aria-label={t('communicationsPageActions')}
        className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
      >
        {props.onSearchChange && (
          <Input
            type="search"
            aria-label={t('communicationsSearchLabel')}
            placeholder={t('communicationsSearchPlaceholder')}
            className="h-9 w-full rounded-xl px-3 text-xs sm:w-60"
            inputClassName="text-start"
            value={props.search}
            onChange={(event) => props.onSearchChange?.(event.target.value)}
          />
        )}
        {props.hasActiveFilters && (
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs" onClick={props.onResetFilters}>
            <X size={14} aria-hidden />
            {t('communicationsClearFilters')}
          </Button>
        )}
        {onDownloadTemplate && onImportFile && onExport && onPrint && (
          <TableActions
            onDownloadTemplate={onDownloadTemplate}
            onImportFile={onImportFile}
            onExport={onExport}
            onPrint={onPrint}
            loading={props.fileActionsLoading}
            disabled={props.loading}
            hideImport={!props.canEdit}
            triggerText={t('communicationsFiles')}
            ariaLabel={t('communicationsFileActions')}
            labels={{
              template: t('downloadTemplate'),
              import: t('importExcel'),
              export: t('exportExcel'),
              print: t('print'),
            }}
          />
        )}
        <Button
          type="button"
          size="sm"
          className="h-9 gap-1.5 rounded-xl px-3.5 font-semibold"
          onClick={props.onAdd}
          disabled={props.addingRow || !props.canEdit}
        >
          <Plus size={15} aria-hidden />
          {t('communicationsAddSim')}
        </Button>
      </div>
    </div>
  );
}

interface TierTableRowProps {
  tier: TierRow;
  employee?: Employee;
  canEdit: boolean;
  canDelete: boolean;
  editor: TierRowEditor;
  onEdit: (tier: TierRow) => void;
  onDelete: (tier: TierRow) => void;
}

function TierTableRow({
  tier,
  employee,
  canEdit,
  canDelete,
  editor,
  onEdit,
  onDelete,
}: Readonly<TierTableRowProps>) {
  const { t } = useTranslation();
  const simNumber = tier.sim_number || '—';
  const employeeName = employee?.name || '—';
  const isAbsconded = employee?.sponsorship_status === 'absconded';
  const draftTier = editor.getRow(tier);
  const delivered = tier.delivery_status === STATUS_DELIVERED;
  const isBusy = editor.savingId === tier.id || editor.deletingId === tier.id;
  const canUnassign = canEdit && !isBusy && (Boolean(tier.employee_id) || delivered);

  return (
    <tr className="border-b border-border/40 transition-colors hover:bg-muted/20">
      <td className="ta-td font-mono font-semibold text-foreground">
        <span dir="ltr">{simNumber}</span>
      </td>
      <td className="ta-td font-semibold text-foreground">
        <span className="block truncate" title={employeeName}>{employeeName}</span>
      </td>
      <td className="ta-td text-foreground/90">{tier.package_type || '—'}</td>
      <td className="ta-td text-center">
        <TierStatusBadge delivered={delivered} isAbsconded={isAbsconded} />
      </td>
      <td className="ta-td font-mono font-semibold text-foreground">
        <span dir="ltr">{tier.renewal_date || '—'}</span>
      </td>
      <td className="ta-td !px-1.5">
        <Input
          type="text"
          aria-label={t('communicationsNotesForSim', { sim: simNumber })}
          placeholder={t('communicationsNotesPlaceholder')}
          className="h-8 w-full min-w-0 rounded-lg border-transparent bg-transparent px-2 text-xs shadow-none hover:border-border/70 hover:bg-muted/30 data-[focused]:border-primary/50 data-[focused]:bg-background"
          inputClassName="text-start"
          value={draftTier.notes ?? ''}
          disabled={!canEdit || editor.savingId === tier.id}
          onChange={(event) => editor.patchRow(tier.id, { notes: event.target.value })}
          onBlur={() => {
            if (canEdit && editor.isDirty(tier)) void editor.saveNotes(tier);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </td>
      <td className="ta-td !px-2 text-center" aria-label={t('communicationsRowActions', { sim: simNumber })}>
        <div className="inline-flex items-center justify-center gap-3 whitespace-nowrap">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canEdit || isBusy}
            onClick={() => onEdit(tier)}
            className="h-auto min-h-7 px-1 text-xs font-semibold text-primary hover:bg-transparent hover:underline"
          >
            {t('communicationsEditAction')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canUnassign}
            onClick={() => void editor.unassignRow(tier)}
            className="h-auto min-h-7 px-1 text-xs font-semibold text-primary hover:bg-transparent hover:underline"
          >
            {t('communicationsUnassignAction')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canDelete || isBusy}
            onClick={() => onDelete(tier)}
            className="h-auto min-h-7 px-1 text-xs font-semibold text-destructive hover:bg-transparent hover:underline"
          >
            {t('communicationsDeleteAction')}
          </Button>
        </div>
      </td>
    </tr>
  );
}

interface TierTableBodyProps {
  loading: boolean;
  rows: TierRow[];
  employeeLookup: ReadonlyMap<string, Employee>;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  canEdit: boolean;
  canDelete: boolean;
  editor: TierRowEditor;
  onEdit: (tier: TierRow) => void;
  onDelete: (tier: TierRow) => void;
}

function TierTableBody({
  loading,
  rows,
  employeeLookup,
  hasActiveFilters,
  onResetFilters,
  canEdit,
  canDelete,
  editor,
  onEdit,
  onDelete,
}: Readonly<TierTableBodyProps>) {
  if (loading) {
    return <SkeletonTableRows columns={7} />;
  }
  if (rows.length === 0) {
    return (
      <tr>
        <td colSpan={7} className="p-0 align-middle">
          <TierEmptyState hasActiveFilters={hasActiveFilters} onResetFilters={onResetFilters} />
        </td>
      </tr>
    );
  }
  return rows.map((tier) => (
    <TierTableRow
      key={tier.id}
      tier={tier}
      employee={employeeLookup.get(tier.employee_id)}
      canEdit={canEdit}
      canDelete={canDelete}
      editor={editor}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  ));
}

export function TierEditableTable({
  loading,
  rows,
  employees,
  allEmployees,
  apps,
  sortField,
  sortDir,
  onSort,
  search = '',
  onSearchChange,
  hasActiveFilters,
  onResetFilters,
  canEdit,
  canDelete,
  editor,
  fileActionsLoading = false,
  onDownloadTemplate,
  onImportFile,
  onExport,
  onPrint,
}: Readonly<TierEditableTableProps>) {
  const { t } = useTranslation();
  const [editingTier, setEditingTier] = useState<TierRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TierRow | null>(null);

  const employeeLookup = useMemo(() => {
    const source = allEmployees ?? employees;
    return new Map(source.map((employee) => [employee.id, employee]));
  }, [allEmployees, employees]);

  const editDialogEmployees = useMemo(() => {
    if (!editingTier?.employee_id) return employees;
    if (employees.some((employee) => employee.id === editingTier.employee_id)) return employees;
    const assigned = employeeLookup.get(editingTier.employee_id);
    return assigned ? [assigned, ...employees] : employees;
  }, [editingTier, employees, employeeLookup]);

  const closeEdit = () => {
    if (editingTier) editor.cancelRow(editingTier.id);
    setEditingTier(null);
  };

  const submitEdit = async () => {
    if (!editingTier) return;
    const saved = await editor.saveRow(editingTier);
    if (saved) setEditingTier(null);
  };

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <TierCardHeader
        search={search}
        onSearchChange={onSearchChange}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={onResetFilters}
        canEdit={canEdit}
        addingRow={editor.addingRow}
        onAdd={() => editor.setAddingRow(true)}
        loading={loading}
        fileActionsLoading={fileActionsLoading}
        onDownloadTemplate={onDownloadTemplate}
        onImportFile={onImportFile}
        onExport={onExport}
        onPrint={onPrint}
      />

      <TableScrollRegion ariaLabel={t('communicationsTable')} className="w-full">
        <table data-sort-managed aria-busy={loading} className="data-table table-fixed text-sm" style={{ width: 920, minWidth: '100%' }}>
          <TierColumns />
          <TierTableHead sortField={sortField} sortDir={sortDir} onSort={onSort} />
          <tbody>
            <TierTableBody
              loading={loading}
              rows={rows}
              employeeLookup={employeeLookup}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={onResetFilters}
              canEdit={canEdit}
              canDelete={canDelete}
              editor={editor}
              onEdit={setEditingTier}
              onDelete={setDeleteTarget}
            />
          </tbody>
        </table>
      </TableScrollRegion>

      <TierFormDialog
        mode="add"
        open={editor.addingRow}
        value={editor.newRow}
        employees={employees}
        apps={apps}
        saving={editor.savingNew}
        error={editor.newRowError}
        onOpenChange={editor.setAddingRow}
        onChange={(patch) => editor.setNewRow((current) => ({ ...current, ...patch }))}
        onSubmit={async () => { await editor.saveNew(); }}
      />

      {editingTier && (
        <TierFormDialog
          mode="edit"
          open
          value={editor.getRow(editingTier)}
          employees={editDialogEmployees}
          apps={apps}
          saving={editor.savingId === editingTier.id}
          error={editor.rowErrors[editingTier.id] ?? null}
          onOpenChange={(open) => { if (!open) closeEdit(); }}
          onChange={(patch) => editor.patchRow(editingTier.id, patch)}
          onSubmit={submitEdit}
        />
      )}

      <TierDeleteDialog tier={deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={(tier) => editor.deleteRow(tier)} />

      <DestructiveConfirmDialog
        open={editor.bulkDeleteConfirmOpen}
        title={t('confirmTiersBulkDeleteTitle')}
        description={t('confirmTiersBulkDeleteDescription', { count: editor.selectedIds.size })}
        confirmLabel={t('confirmDeleteAction')}
        pending={editor.bulkDeleting}
        onOpenChange={(open) => { if (!open) editor.cancelBulkDelete(); }}
        onConfirm={() => void editor.bulkDelete()}
      />
    </div>
  );
}
