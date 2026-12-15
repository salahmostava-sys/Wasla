import { formatCurrency } from '@shared/lib/formatters';

import { useEffect, useId, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Plus, Trash2, Wrench, Save } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Combobox } from '@shared/components/ui/combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import * as maintenanceService from '@services/maintenanceService';
import type { SparePart } from '@services/maintenanceService';
import { useInvalidateMaintenanceQueries } from '@modules/maintenance/hooks/useMaintenanceData';
import { useTl } from '@app/i18n/literals';

const MAINT_TYPES = [
  'غيار زيت',
  'صيانة دورية',
  'إطارات',
  'بطارية',
  'فرامل',
  'أعطال',
  'أخرى',
] as const;

type VehicleOpt = { id: string; plate_number: string; brand?: string | null };
type PartRow = { id: string; part_id: string; quantity_used: string; cost_at_time: string };

type Props = Readonly<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  vehicles: VehicleOpt[];
  spareParts: SparePart[];
  editLog?: import('@services/maintenanceService').MaintenanceLogWithDetails | null;
}>;

function newPartRow(): PartRow {
  return { id: crypto.randomUUID(), part_id: '', quantity_used: '1', cost_at_time: '' };
}

export function AddMaintenanceModal({ open, onOpenChange, vehicles, spareParts, editLog }: Props) {
  const tl = useTl();
  const formId = useId();
  const { toast } = useToast();
  const invalidate = useInvalidateMaintenanceQueries();

  const [vehicleId, setVehicleId] = useState('');
  const [maintenanceDate, setMaintenanceDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [maintType, setMaintType] = useState<string>(MAINT_TYPES[0]);
  const [totalCostOverride, setTotalCostOverride] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<PartRow[]>([]);
  const [saving, setSaving] = useState(false);

  const vehicleOptions = useMemo(
    () => vehicles.map((v) => ({ value: v.id, label: v.brand ? `${v.plate_number} — ${v.brand}` : v.plate_number })),
    [vehicles]
  );

  useEffect(() => {
    if (!open) return;
    if (editLog) {
      setVehicleId(editLog.vehicle_id);
      setMaintenanceDate(editLog.maintenance_date);
      setMaintType(editLog.type);
      setNotes(editLog.notes ?? '');
      
      const partsRows = editLog.maintenance_parts?.map(p => ({
        id: crypto.randomUUID(),
        part_id: p.part_id,
        quantity_used: String(p.quantity_used),
        cost_at_time: String(p.cost_at_time),
      })) || [];
      setRows(partsRows);

      const partsSum = partsRows.reduce((sum, r) => sum + (Number.parseFloat(r.quantity_used) || 0) * (Number.parseFloat(r.cost_at_time) || 0), 0);
      if (editLog.total_cost && editLog.total_cost !== partsSum) {
        setTotalCostOverride(String(editLog.total_cost));
      } else {
        setTotalCostOverride('');
      }
    } else {
      setVehicleId('');
      setMaintenanceDate(format(new Date(), 'yyyy-MM-dd'));
      setMaintType(MAINT_TYPES[0]);
      setTotalCostOverride('');
      setNotes('');
      setRows([]);
    }
  }, [open, editLog]);

  const applyPartFieldChange = (row: PartRow, field: keyof PartRow, value: string): PartRow => {
    const updated = { ...row, [field]: value };
    if (field !== 'part_id' || !value) return updated;
    const part = spareParts.find(p => p.id === value);
    if (part) updated.cost_at_time = String(part.unit_cost);
    return updated;
  };

  const handlePartChange = (rowId: string, field: keyof PartRow, value: string) => {
    setRows(prev => prev.map(r => (r.id === rowId ? applyPartFieldChange(r, field, value) : r)));
  };

  const removePartRow = (rowId: string) => {
    setRows(prev => prev.filter(r => r.id !== rowId));
  };

  const partsTotalCost = rows.reduce((sum, r) => {
    const qty = Number.parseFloat(r.quantity_used) || 0;
    const cost = Number.parseFloat(r.cost_at_time) || 0;
    return sum + qty * cost;
  }, 0);

  const finalTotalCost = totalCostOverride !== ''
    ? Number.parseFloat(totalCostOverride) || 0
    : partsTotalCost;

  const validatedParts = () => {
    if (!vehicleId) { toast({ title: tl('اختر المركبة'), variant: 'destructive' }); return null; }
    if (!maintenanceDate) { toast({ title: tl('اختر التاريخ'), variant: 'destructive' }); return null; }

    const validParts = rows.filter(r => r.part_id && Number.parseFloat(r.quantity_used) > 0);
    const hasInvalidPart = validParts.some(r => Number.parseFloat(r.cost_at_time) <= 0);
    if (hasInvalidPart) {
      toast({ title: tl('أدخل سعر الشراء لكل قطعة'), variant: 'destructive' });
      return null;
    }

    const partIds = validParts.map(r => r.part_id);
    const uniquePartIds = new Set(partIds);
    if (partIds.length !== uniquePartIds.size) {
      toast({ title: tl('لا يمكن إضافة نفس القطعة أكثر من مرة'), variant: 'destructive' });
      return null;
    }
    return validParts;
  };

  const saveLog = async (validParts: PartRow[]) => {
    const parts = validParts.map(r => ({
      part_id: r.part_id,
      quantity_used: Number.parseFloat(r.quantity_used),
      cost_at_time: Number.parseFloat(r.cost_at_time),
    }));

    const logData = {
      vehicle_id: vehicleId,
      maintenance_date: maintenanceDate,
      type: maintType,
      notes: notes || null,
      total_cost: finalTotalCost,
    };

    if (editLog) {
      const original = new Map(editLog.maintenance_parts.map(part => [part.part_id, part]));
      const unchanged = parts.length === editLog.maintenance_parts.length && parts.every(part => {
        const previous = original.get(part.part_id);
        return previous && Number(previous.quantity_used) === part.quantity_used
          && Number(previous.cost_at_time) === part.cost_at_time;
      });
      await maintenanceService.updateMaintenanceLog(editLog.id, logData, unchanged ? undefined : parts);
    } else {
      await maintenanceService.createMaintenanceLog(logData, parts);
    }
  };

  const missingCost = (parts: PartRow[]) => parts.length === 0 && !totalCostOverride;

  const handleSave = async () => {
    if (saving) return;
    const validParts = validatedParts();
    if (!validParts) return;

    setSaving(true);
    try {
      if (missingCost(validParts)) {
        toast({ title: tl('أدخل التكلفة أو أضف قطع غيار'), variant: 'destructive' });
        setSaving(false);
        return;
      }

      await saveLog(validParts);

      toast({ title: tl('تم تسجيل الصيانة بنجاح') });
      invalidate();
      onOpenChange(false);
    } catch (err) {
      toast({ title: tl('خطأ'), description: (err as Error).message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench size={18} className="text-primary" />
            {editLog ? tl('تعديل عملية صيانة') : tl('تسجيل عملية صيانة')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Vehicle + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-vehicle`}>{tl('المركبة')}{' '}<span className="text-destructive">*</span></Label>
              <Combobox
                id={`${formId}-vehicle`}
                options={vehicleOptions}
                value={vehicleId}
                onChange={setVehicleId}
                placeholder={tl('ابحث عن المركبة…')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-date`}>{tl('التاريخ')}{' '}<span className="text-destructive">*</span></Label>
              <Input
                id={`${formId}-date`}
                type="date"
                value={maintenanceDate}
                onChange={e => setMaintenanceDate(e.target.value)}
              />
            </div>
          </div>

          {/* Type + Total Cost */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label id={`${formId}-type-label`}>{tl('نوع الصيانة')}{' '}<span className="text-destructive">*</span></Label>
              <Select value={maintType} onValueChange={setMaintType}>
                <SelectTrigger aria-labelledby={`${formId}-type-label`} className="h-10 w-full text-sm">
                  <SelectValue placeholder={tl('نوع الصيانة')} />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {MAINT_TYPES.map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-cost`}>
                {tl('التكلفة الكلية (ر.س)')}
                {rows.length > 0 && partsTotalCost > 0 && (
                  <span className="text-xs text-muted-foreground ms-1">
                    {tl('— محسوبة تلقائياً: {{value}}', { value: partsTotalCost.toLocaleString('en-US') })}
                  </span>
                )}
              </Label>
              <Input
                id={`${formId}-cost`}
                type="number"
                min="0"
                placeholder={rows.length > 0 ? String(partsTotalCost) : tl('أدخل التكلفة')}
                value={totalCostOverride}
                onChange={e => setTotalCostOverride(e.target.value)}
              />
            </div>
          </div>

          <ResizableTextarea
            label={tl('ملاحظات')}
            placeholder={tl('مثال: تم استبدال فلتر الزيت وزيت المحرك، كيلومتراج 85,000')}
            value={notes}
            onChange={e => setNotes(e.target.value)}
            resizeMode="vertical"
            minHeight={70}
          />

          {/* Spare Parts Used */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{tl('قطع الغيار المستخدمة (اختياري)')}</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRows(prev => [...prev, newPartRow()])}
                className="gap-1 text-xs"
              >
                <Plus size={14} />{' '}{tl('إضافة قطعة')}
              </Button>
            </div>

            {rows.length > 0 && (
              <div className="border border-border rounded-lg overflow-hidden">
                <table className="data-table data-table-compact w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-start py-2 px-1.5.5 font-medium">{tl('القطعة')}</th>
                      <th className="table-col-compact text-start py-2 px-1.5.5 font-medium w-24">{tl('الكمية')}</th>
                      <th className="text-start py-2 px-1.5.5 font-medium w-32">{tl('سعر الشراء/قطعة')}</th>
                      <th className="py-2 px-1.5.5 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((row, index) => (
                      <tr key={row.id}>
                        <td className="py-2 px-1.5">
                          <Select
                            value={row.part_id}
                            onValueChange={value => handlePartChange(row.id, 'part_id', value)}
                          >
                            <SelectTrigger aria-label={tl('القطعة {{value}}', { value: index + 1 })} className="h-9 w-full text-sm">
                              <SelectValue placeholder={tl('اختر القطعة…')} />
                            </SelectTrigger>
                            <SelectContent dir="rtl">
                              {spareParts.map(part => (
                                <SelectItem key={part.id} value={part.id}>
                                  {tl('{{name_ar}} (رصيد: {{stock_quantity}} {{unit}})', { name_ar: part.name_ar, stock_quantity: part.stock_quantity, unit: part.unit })}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="py-2 px-1.5">
                          <Input
                            aria-label={tl('كمية القطعة {{value}}', { value: index + 1 })}
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={row.quantity_used}
                            onChange={e => handlePartChange(row.id, 'quantity_used', e.target.value)}
                          />
                        </td>
                        <td className="py-2 px-1.5">
                          <Input
                            aria-label={tl('سعر القطعة {{value}}', { value: index + 1 })}
                            type="number"
                            min="0"
                            placeholder="0.00"
                            value={row.cost_at_time}
                            onChange={e => handlePartChange(row.id, 'cost_at_time', e.target.value)}
                          />
                        </td>
                        <td className="py-2 px-1.5 text-center">
                          <Button type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={tl('حذف القطعة')}
                            onClick={() => removePartRow(row.id)}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 size={14} className="text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {rows.length > 0 && partsTotalCost > 0 && (
                    <tfoot className="bg-muted/30">
                      <tr>
                        <td colSpan={2} className="py-2 px-1.5.5 text-start text-sm font-semibold">
                          {tl('إجمالي قطع الغيار:')}
                        </td>
                        <td colSpan={2} className="py-2 px-1.5.5 text-sm font-bold text-primary">
                          {formatCurrency(partsTotalCost)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>

          {/* Summary */}
          {finalTotalCost > 0 && (
            <div className="bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 flex items-center justify-between">
              <span className="text-sm font-medium">{tl('إجمالي تكلفة الصيانة:')}</span>
              <span className="text-lg font-bold font-mono tabular-nums text-primary">
                {formatCurrency(finalTotalCost)}
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5">
            {saving ? tl('جاري الحفظ…') : <><Save size={14} aria-hidden />{' '}{tl('حفظ الصيانة')}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
