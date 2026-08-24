import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@shared/components/ui/badge';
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
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { ThSort } from '@modules/employees/components/tiers/TierComponents';
import { TierFormDialog } from '@modules/employees/components/tiers/TierFormDialog';
import { TierEmptyState, TierLoadingState } from '@modules/employees/components/tiers/TierPageSections';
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

function PlatformList({ tier, apps }: Readonly<{ tier: TierRow; apps: AppRow[] }>) {
  const selected = apps.filter((app) => tier.app_ids.includes(app.id));
  if (selected.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {selected.map((app) => <Badge key={app.id} variant="outline">{app.name}</Badge>)}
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
    <div className="flex min-h-0 w-full flex-1 flex-col rounded-2xl border border-border/50 bg-card shadow-sm">
      {loading ? (
        <TierLoadingState />
      ) : (
        <TableScrollRegion ariaLabel={t('communicationsTable')} className="min-h-0 w-full flex-1">
          <table className="data-table w-full min-w-[1040px] table-fixed text-sm">
            <colgroup>
              <col className="w-[5%]" />
              <col className="w-[15%]" />
              <col className="w-[20%]" />
              <col className="w-[12%]" />
              <col className="w-[11%]" />
              <col className="w-[16%]" />
              <col className="w-[13%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="ta-th border-b border-border/50">{t('sequence')}</th>
                <ThSort field="sim_number" label={t('communicationsSimNumber')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
                <ThSort field="employee_name" label={t('communicationsRider')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
                <ThSort field="package_type" label={t('communicationsPackageType')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
                <ThSort field="delivery_status" label={t('communicationsStatus')} sortField={sortField} sortDir={sortDir} onSort={onSort} />
                <th scope="col" className="ta-th border-b border-border/50">{t('communicationsPlatforms')}</th>
                <th scope="col" className="ta-th border-b border-border/50">{t('communicationsNotes')}</th>
                <th scope="col" className="ta-th border-b border-border/50">{t('communicationsActions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-0 align-middle">
                    <TierEmptyState hasActiveFilters={hasActiveFilters} onResetFilters={onResetFilters} />
                  </td>
                </tr>
              ) : rows.map((tier, index) => {
                const simNumber = tier.sim_number || '—';
                const employeeName = employees.find((employee) => employee.id === tier.employee_id)?.name || '—';
                return (
                  <tr key={tier.id} className="border-b border-border/30 transition-colors hover:bg-muted/10">
                    <td className="ta-td text-center font-semibold text-muted-foreground">{index + 1}</td>
                    <td className="ta-td font-mono" dir="ltr">{simNumber}</td>
                    <td className="ta-td">{employeeName}</td>
                    <td className="ta-td">{tier.package_type}</td>
                    <td className="ta-td">
                      <Badge variant={tier.delivery_status === STATUS_DELIVERED ? 'default' : 'secondary'}>
                        {t(tier.delivery_status === STATUS_DELIVERED ? 'communicationsDelivered' : 'communicationsNotDelivered')}
                      </Badge>
                    </td>
                    <td className="ta-td"><PlatformList tier={tier} apps={apps} /></td>
                    <td className="ta-td"><span className="line-clamp-2" title={tier.notes ?? undefined}>{tier.notes || '—'}</span></td>
                    <td className="ta-td" aria-label={t('communicationsRowActions', { sim: simNumber })}>
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          aria-label={t('communicationsEditAction', { sim: simNumber })}
                          title={t('edit')}
                          disabled={!canEdit}
                          onClick={() => setEditingTier(tier)}
                        >
                          <Pencil size={15} aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                          aria-label={t('communicationsDeleteAction', { sim: simNumber })}
                          title={t('delete')}
                          disabled={!canDelete || editor.deletingId === tier.id}
                          onClick={() => setDeleteTarget(tier)}
                        >
                          <Trash2 size={15} aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScrollRegion>
      )}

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

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('communicationsDeleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('communicationsDeleteDescription', { sim: deleteTarget?.sim_number || '—' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (deleteTarget) void editor.deleteRow(deleteTarget); }}
            >
              {t('confirmDelete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
