import { Check, Loader2, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import {
  AppMultiSelect,
  EmployeeSelect,
  ThSort,
} from '@modules/employees/components/tiers/TierComponents';
import {
  TierEmptyState,
  TierLoadingState,
} from '@modules/employees/components/tiers/TierPageSections';
import {
  areAllVisibleTiersSelected,
  toggleVisibleTierSelection,
  type TierRowEditor,
} from '@modules/employees/hooks/useTierRowEditor';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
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
  editor: TierRowEditor;
}

export function TierEditableTable({
  loading,
  rows: filtered,
  employees,
  apps,
  sortField,
  sortDir,
  onSort: handleSort,
  hasActiveFilters,
  onResetFilters: resetFilters,
  canEdit,
  editor,
}: Readonly<TierEditableTableProps>) {
  const {
    addingRow,
    setAddingRow,
    newRow,
    setNewRow,
    savingNew,
    selectedIds,
    setSelectedIds,
    savingId,
    getRow,
    isDirty,
    patchRow,
    cancelRow,
    saveRow,
    saveNew,
  } = editor;

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full bg-card border border-border/50 shadow-sm rounded-2xl">
        {loading ? (
          <TierLoadingState />
        ) : (
          <TableScrollRegion ariaLabel="جدول شرائح الموظفين" className="flex-1 min-h-0 w-full">
            <table className="data-table w-full min-w-[980px] table-fixed text-sm">
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[16%]" />
                <col className="w-[28%]" />
                <col className="w-[11%]" />
                <col className="w-[13%]" />
                <col className="w-[19%]" />
                <col className="w-[8%]" />
              </colgroup>
              <thead className="bg-muted/50">
                <tr>
                  <th scope="col" className="ta-th border-b border-border/50">التسلسل</th>
                  <ThSort field="sim_number" label="رقم الشريحة" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                  <ThSort field="employee_name" label="المندوب" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                  <ThSort field="package_type" label="نوع الباقة" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                  <ThSort field="delivery_status" label="الحالة" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                  <th scope="col" className="ta-th border-b border-border/50 min-w-0">المنصات</th>
                  <th scope="col" className="ta-th border-b border-border/50">
                    <div className="flex items-center justify-center gap-2">
                      <Checkbox
                        aria-label="تحديد كل الصفوف"
                        checked={areAllVisibleTiersSelected(filtered.map(tier => tier.id), selectedIds)}
                        onCheckedChange={checked => setSelectedIds(toggleVisibleTierSelection(
                          selectedIds,
                          filtered.map(tier => tier.id),
                          checked === true,
                        ))}
                      />
                      <span>إجراءات</span>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* ── Add new row ── */}
                {addingRow && (
                  <tr className="border-b border-border/30 bg-primary/5">
                    <td className="ta-td text-center font-semibold text-muted-foreground">جديد</td>
                    {/* sim_number */}
                    <td className="ta-td min-w-0 align-top">
                      <Input
                        value={newRow.sim_number ?? ''}
                        onChange={e => setNewRow(p => ({ ...p, sim_number: e.target.value }))}
                        placeholder="رقم الشريحة"
                        className="h-8 text-xs w-full min-w-0"
                        dir="ltr"
                      />
                    </td>
                    {/* employee */}
                    <td className="ta-td min-w-0 align-top">
                      <div className="w-full min-w-0">
                        <EmployeeSelect employees={employees} value={newRow.employee_id ?? ''} onChange={id => setNewRow(p => ({ ...p, employee_id: id }))} />
                      </div>
                    </td>
                    {/* package */}
                    <td className="ta-td min-w-0 align-top">
                      <Input
                        value={newRow.package_type ?? ''}
                        onChange={e => setNewRow(p => ({ ...p, package_type: e.target.value }))}
                        placeholder="نوع الباقة"
                        className="h-8 text-xs w-full min-w-0"
                      />
                    </td>
                    {/* status */}
                    <td className="ta-td min-w-0 align-top">
                      <Select
                        value={newRow.delivery_status || STATUS_DELIVERED}
                        onValueChange={value => setNewRow(current => ({ ...current, delivery_status: value }))}
                      >
                        <SelectTrigger className="h-8 w-full min-w-0 max-w-full text-xs">
                          <SelectValue placeholder="حالة التسليم" />
                        </SelectTrigger>
                        <SelectContent dir="rtl">
                          <SelectItem value={STATUS_DELIVERED}>مسلّمة</SelectItem>
                          <SelectItem value={STATUS_NOT_DELIVERED}>غير مسلم</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    {/* apps */}
                    <td className="ta-td min-w-0 align-top">
                      <AppMultiSelect apps={apps} selected={newRow.app_ids || []} onChange={ids => setNewRow(p => ({ ...p, app_ids: ids }))} />
                    </td>
                    {/* actions */}
                    <td className="ta-td align-top">
                      <div className="flex items-center justify-center gap-1">
                        <Button size="sm" onClick={saveNew} disabled={savingNew || !canEdit} className="h-7 px-2 text-xs gap-1">
                          {savingNew ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                          حفظ
                        </Button>
                        <Button variant="ghost" type="button" aria-label="إلغاء الإضافة" onClick={() => setAddingRow(false)} className="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground transition-colors">
                          <X size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )}

                {/* ── Data rows ── */}
                {filtered.length === 0 && !addingRow ? (
                  <tr>
                    <td colSpan={7} className="p-0 align-middle">
                      <TierEmptyState hasActiveFilters={hasActiveFilters} onResetFilters={resetFilters} />
                    </td>
                  </tr>
                ) : (
                  filtered.map((tier, index) => {
                    const row   = getRow(tier);
                    const dirty = isDirty(tier);

                    return (
                      <tr key={tier.id} className={`border-b border-border/30 hover:bg-muted/10 transition-colors ${dirty ? 'bg-primary/5' : ''}`}>
                        <td className="ta-td text-center font-semibold text-muted-foreground">{index + 1}</td>
                        {/* sim_number */}
                        <td className="ta-td min-w-0 align-top">
                          <Input
                            value={row.sim_number ?? ''}
                            onChange={e => patchRow(tier.id, { sim_number: e.target.value })}
                            className="h-8 text-xs w-full min-w-0 font-mono"
                            dir="ltr"
                            placeholder="—"
                          />
                        </td>

                        {/* employee */}
                        <td className="ta-td min-w-0 align-top">
                          <div className="w-full min-w-0">
                            <EmployeeSelect
                              employees={employees}
                              value={row.employee_id}
                              onChange={id => {
                                const e = employees.find(x => x.id === id);
                                const newStatus = e?.sponsorship_status === 'absconded' ? STATUS_NOT_DELIVERED : row.delivery_status;
                                patchRow(tier.id, { employee_id: id, delivery_status: newStatus });
                              }}
                            />
                          </div>
                        </td>

                        {/* package_type */}
                        <td className="ta-td min-w-0 align-top">
                          <Input
                            value={row.package_type ?? ''}
                            onChange={e => patchRow(tier.id, { package_type: e.target.value })}
                            className="h-8 text-xs w-full min-w-0"
                            placeholder="نوع الباقة"
                          />
                        </td>


                        {/* status */}
                        <td className="ta-td min-w-0 align-top">
                          <Select value={row.delivery_status} onValueChange={value => patchRow(tier.id, { delivery_status: value })}>
                            <SelectTrigger className={`h-8 w-full min-w-0 max-w-full text-xs font-medium ${row.delivery_status === STATUS_DELIVERED ? 'border-success/30 bg-success/5 text-success' : 'border-destructive/30 bg-destructive/10 text-destructive'}`}>
                              <SelectValue placeholder="حالة التسليم" />
                            </SelectTrigger>
                            <SelectContent dir="rtl">
                              <SelectItem value={STATUS_DELIVERED}>مسلّمة</SelectItem>
                              <SelectItem value={STATUS_NOT_DELIVERED}>غير مسلم</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>

                        {/* apps */}
                        <td className="ta-td min-w-0 align-top">
                          <AppMultiSelect
                            apps={apps}
                            selected={row.app_ids || []}
                            onChange={ids => patchRow(tier.id, { app_ids: ids })}
                          />
                        </td>

                        {/* actions */}
                        <td className="ta-td align-top">
                          <div className="flex items-center justify-center gap-1">
                            {dirty ? (
                              <>
                                <Button size="sm" onClick={() => saveRow(tier)} disabled={savingId === tier.id || !canEdit} className="h-7 px-2 text-xs gap-1">
                                  {savingId === tier.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                                  حفظ
                                </Button>
                                <Button variant="ghost" type="button" aria-label="إلغاء التعديل" onClick={() => cancelRow(tier.id)} className="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground transition-colors">
                                  <X size={13} />
                                </Button>
                              </>
                            ) : (
                               <Checkbox
                                      aria-label={`تحديد الشريحة ${tier.sim_number}`}
                                      className="h-4 w-4 cursor-pointer"
                                      checked={selectedIds.has(tier.id)}
                                      onCheckedChange={checked => {
                                        const next = new Set(selectedIds);
                                        if (checked) next.add(tier.id); else next.delete(tier.id);
                                        setSelectedIds(next);
                                      }} />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableScrollRegion>
        )}
    </div>
  );
}
