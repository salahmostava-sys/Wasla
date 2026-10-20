import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Bike, Car, ClipboardList } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Combobox } from '@shared/components/ui/combobox';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { vehicleService } from '@services/vehicleService';
import type { Employee, Vehicle } from '@modules/vehicles/types/vehicleAssignment';
import { useTl } from '@app/i18n/literals';

export const AssignmentFormModal = ({
  open, onClose, onSaved, freeVehicles, employees,
}: {
  open: boolean; onClose: () => void; onSaved: () => void;
  freeVehicles: Vehicle[]; employees: Employee[];
}) => {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const nowStr = () => {
    const d = new Date();
    return `${format(d, 'yyyy-MM-dd')}T${format(d, 'HH:mm')}`;
  };
  const [form, setForm] = useState({ vehicle_id: '', employee_id: '', start_at: nowStr(), notes: '', reason: '' });

  const employeeOptions = useMemo(
    () => employees.map((emp) => ({ value: emp.id, label: emp.name })),
    [employees]
  );

  useEffect(() => { if (open) setForm({ vehicle_id: '', employee_id: '', start_at: nowStr(), notes: '', reason: '' }); }, [open]);

  const handleSave = async () => {
    if (!form.vehicle_id || !form.employee_id)
      return toast({ title: tl('يرجى اختيار المركبة والمندوب'), variant: 'destructive' });
    setSaving(true);
    try {
      const startAt = new Date(form.start_at);
      await vehicleService.createAssignment({
        vehicle_id: form.vehicle_id,
        employee_id: form.employee_id,
        start_date: format(startAt, 'yyyy-MM-dd'),
        start_at: startAt.toISOString(),
        notes: form.notes || undefined,
        reason: form.reason || null,
      });
      toast({ title: tl('تم تسجيل التسليم بنجاح') });
      onSaved(); onClose();
    } catch (e) {
      logError('[VehicleAssignment] load failed', e);
      const message = getErrorMessage(e, tl('حدث خطأ غير متوقع'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList size={18} className="text-primary" />
            {tl('تسجيل تسليم مركبة')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            {freeVehicles.length === 0 ? (
              <>
                <div className="text-sm font-medium mb-1 block">
                  {tl('المركبة *{{value}}', { value: ' ' })}
                  <span className="text-xs text-muted-foreground font-normal ms-2">
                    {tl('(المركبات الفاضية فقط — 0 متاحة)')}
                  </span>
                </div>
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive flex items-center gap-2">
                  <AlertCircle size={16} />
                  {tl('لا توجد مركبات متاحة — كل المركبات النشطة مرتبطة بمناديب أو في صيانة/إيجار')}
                </div>
              </>
            ) : (
              <>
                <label id="vehicle-select-label" htmlFor="vehicle-select" className="text-sm font-medium mb-1 block">
                  {tl('المركبة *{{value}}', { value: ' ' })}
                  <span className="text-xs text-muted-foreground font-normal ms-2">
                    {tl('(المركبات الفاضية فقط — {{freeVehiclesCount}} متاحة)', { freeVehiclesCount: freeVehicles.length })}
                  </span>
                </label>
                <Select value={form.vehicle_id} onValueChange={v => setForm(p => ({ ...p, vehicle_id: v }))}>
                  <SelectTrigger id="vehicle-select"><SelectValue placeholder={tl('اختر المركبة الفاضية')} /></SelectTrigger>
                  <SelectContent>
                    {freeVehicles.map(v => (
                      <SelectItem key={v.id} value={v.id}>
                        <span className="flex items-center gap-2">
                          {v.type === 'motorcycle' ? <Bike size={14} aria-hidden /> : <Car size={14} aria-hidden />}
                          <span className="font-mono font-bold">{v.plate_number}</span>
                          {(v.brand || v.model) && (
                            <span className="text-muted-foreground text-xs">— {v.brand} {v.model}</span>
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">{tl('المندوب *')}</label>
            <Combobox
              options={employeeOptions}
              value={form.employee_id}
              onChange={v => setForm(p => ({ ...p, employee_id: v }))}
              placeholder={tl('ابحث عن اسم المندوب...')}
            />
          </div>

          <div>
            <label id="assign-date-label" htmlFor="assign-date" className="text-sm font-medium mb-1 block">{tl('تاريخ ووقت الاستلام')}</label>
            <Input id="assign-date" type="datetime-local" value={form.start_at} onChange={e => setForm(p => ({ ...p, start_at: e.target.value }))} />
          </div>

          <div>
            <label id="assign-reason-label" htmlFor="assign-reason" className="text-sm font-medium mb-1 block">{tl('سبب التسليم')}</label>
            <Input id="assign-reason" value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} placeholder={tl('مثال: توصيل شيفت صباحي...')} />
          </div>

          <ResizableTextarea
            label={tl('ملاحظات')}
            id="assign-notes"
            value={form.notes}
            onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
            placeholder={tl('أي ملاحظات إضافية...')}
            resizeMode="vertical"
            minHeight={70}
          />
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving || freeVehicles.length === 0}>
            {saving ? tl('جاري الحفظ...') : tl('تسجيل التسليم')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
