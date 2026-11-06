import { useState } from 'react';
import { MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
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
import { readablePlatformText } from '@shared/lib/colorContrast';

interface TierEditableTableProps {
  loading: boolean;
  rows: TierRow[];
  employees: Employee[];
  apps: AppRow[];
  sortField: string | null;
  sortDir: SortDir;
  onSort: (field: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  canEdit: boolean;
  canDelete: boolean;
  editor: TierRowEditor;
}

function TierColumns() {
  return (
    <colgroup>
      <col className="w-10" />
      <col className="w-28" />
      <col className="w-44" />
      <col className="w-32" />
      <col className="w-24" />
      <col className="w-40" />
      <col className="w-40" />
      <col className="w-12" />
    </colgroup>
  );
}

function TierTableHead({ sortField, sortDir, onSort }: Readonly<Pick<TierEditableTableProps, 'sortField' | 'sortDir' | 'onSort'>>) {
  const { t } = useTranslation();
  return (
    <thead className="bg-muted/50">
      <tr>
        <th scope="col" className="table-col-compact ta-th border-b border-border/50 text-center">{t('sequence')}</th>
        <ThSort field="sim_number" label={t('communicationsSimNumber')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="employee_name" label={t('communicationsRider')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="package_type" label={t('communicationsPackageType')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <ThSort field="delivery_status" label={t('communicationsStatus')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
        <th scope="col" className="ta-th border-b border-border/50">{t('communicationsPlatforms')}</th>
        <th scope="col" className="ta-th border-b border-border/50">{t('communicationsNotes')}</th>
        <th scope="col" className="ta-th border-b border-border/50 text-center">{t('communicationsActions')}</th>
      </tr>
    </thead>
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
        <TierDeleteDialogText sim={tier?.sim_number || '—'} />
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

function TierDeleteDialogText({ sim }: Readonly<{ sim: string }>) {
  const { t } = useTranslation();
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t('communicationsDeleteTitle')}</AlertDialogTitle>
      <AlertDialogDescription>{t('communicationsDeleteDescription', { sim })}</AlertDialogDescription>
    </AlertDialogHeader>
  );
}

function PlatformList({ tier, apps }: Readonly<{ tier: TierRow; apps: AppRow[] }>) {
  const selected = apps.filter((app) => tier.app_ids.includes(app.id));
  if (selected.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {selected.map((app) => (
        <Badge
          key={app.id}
          variant="outline"
          className="border-transparent"
          style={{ backgroundColor: app.brand_color, color: readablePlatformText(app.brand_color, app.text_color) }}
        >
          {app.name}
        </Badge>
      ))}
    </div>
  );
}

export function TierEditableTable({
  loading,
  rows,
  employees,
  apps,
  sortField,
  sortDir,
  onSort,
  hasActiveFilters,
  onResetFilters,
  canEdit,
  canDelete,
  editor,
}: Readonly<TierEditableTableProps>) {
  const { t } = useTranslation();
  const [editingTier, setEditingTier] = useState<TierRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TierRow | null>(null);

  const closeEdit = () => {
    if (editingTier) editor.cancelRow(editingTier.id);
    setEditingTier(null);
  };

  const submitEdit = async () => {
    if (!editingTier) return;
    const saved = await editor.saveRow(editingTier);
    if (saved) setEditingTier(null);
  };

  const submitNew = async () => {
    await editor.saveNew();
  };

  return (
    <div className="flex w-full flex-col rounded-2xl border border-border/50 bg-card shadow-sm">
        <TableScrollRegion ariaLabel={t('communicationsTable')} className="w-full">
          <table data-sort-managed aria-busy={loading} className="data-table table-fixed text-sm" style={{ width: 920, minWidth: '100%' }}>
            <TierColumns />
            <TierTableHead sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <tbody>
              {loading ? (
                <SkeletonTableRows columns={8} />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-0 align-middle">
                    <TierEmptyState hasActiveFilters={hasActiveFilters} onResetFilters={onResetFilters} />
                  </td>
                </tr>
              ) : rows.map((tier, index) => {
                const simNumber = tier.sim_number || '—';
                const employeeName = employees.find((employee) => employee.id === tier.employee_id)?.name || '—';
                const draftTier = editor.getRow(tier);
                const delivered = tier.delivery_status === STATUS_DELIVERED;
                return (
                  <tr key={tier.id} className="border-b border-border/30 transition-colors hover:bg-muted/10">
                    <td className="ta-td text-center font-semibold text-muted-foreground">{index + 1}</td>
                    <td className="ta-td font-mono"><span dir="ltr">{simNumber}</span></td>
                    <td className="ta-td"><span className="block truncate" title={employeeName}>{employeeName}</span></td>
                    <td className="ta-td">{tier.package_type}</td>
                    <td className="ta-td">
                      <Badge
                        variant="outline"
                        className={delivered
                          ? 'border-success/30 bg-success/10 text-success'
                          : 'border-warning/30 bg-warning/10 text-warning'}
                      >
                        {t(delivered ? 'communicationsDelivered' : 'communicationsNotDelivered')}
                      </Badge>
                    </td>
                    <td className="ta-td"><PlatformList tier={tier} apps={apps} /></td>
                    <td className="ta-td !px-1.5">
                      <Input
                        type="text"
                        aria-label={t('communicationsNotesForSim', { sim: simNumber })}
                        className="h-8 w-full min-w-0 px-2 text-xs"
                        inputClassName="text-start"
                        value={draftTier.notes ?? ''}
                        disabled={!canEdit || editor.savingId === tier.id}
                        onChange={(event) => editor.patchRow(tier.id, { notes: event.target.value })}
                        onBlur={() => {
                          if (canEdit && editor.isDirty(tier)) void editor.saveRow(tier);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') event.currentTarget.blur();
                        }}
                      />
                    </td>
                    <td className="ta-td !px-1 text-center" aria-label={t('communicationsRowActions', { sim: simNumber })}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-muted-foreground"
                            aria-label={t('communicationsRowActions', { sim: simNumber })}
                          >
                            <MoreVertical size={17} aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-28 min-w-28">
                          <DropdownMenuItem
                            className="whitespace-nowrap"
                            disabled={!canEdit}
                            onClick={() => setEditingTier(tier)}
                          >
                            <Pencil size={14} aria-hidden />
                            {t('communicationsEditAction')}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="whitespace-nowrap text-destructive focus:text-destructive"
                            disabled={!canDelete || editor.deletingId === tier.id}
                            onClick={() => setDeleteTarget(tier)}
                          >
                            <Trash2 size={14} aria-hidden />
                            {t('communicationsDeleteAction')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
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
        onSubmit={submitNew}
      />

      {editingTier && (
        <TierFormDialog
          mode="edit"
          open
          value={editor.getRow(editingTier)}
          employees={employees}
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
