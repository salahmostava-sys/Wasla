import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { vehicleService } from '@services/vehicleService';
import { getErrorMessage } from '@services/serviceError';
import { toast } from '@shared/components/ui/sonner';
import type { Vehicle } from '@modules/vehicles/types/vehicleAssignment';

export function RentalAssignmentDialog({ open, onClose, onSaved, vehicles }: Readonly<{
  open: boolean; onClose: () => void; onSaved: () => void; vehicles: Vehicle[];
}>) {
  const [vehicleId, setVehicleId] = useState('');
  const [lessorName, setLessorName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setVehicleId(''); setLessorName(''); setStartDate(''); }
  }, [open]);

  const save = async () => {
    if (!vehicleId || !lessorName.trim() || !startDate) {
      toast.error('اختر المركبة وأدخل اسم المؤجر وتاريخ البداية');
      return;
    }
    setSaving(true);
    try {
      await vehicleService.createRentalAssignment({ vehicle_id: vehicleId, lessor_name: lessorName.trim(), start_date: startDate });
      toast.success('تم تسجيل فترة الإيجار في سجل توزيع المركبات');
      onSaved(); onClose();
    } catch (error) {
      toast.error('تعذّر تسجيل الإيجار', { description: getErrorMessage(error) });
    } finally { setSaving(false); }
  };

  return <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
    <DialogContent dir="rtl" className="max-w-md">
      <DialogHeader><DialogTitle>تسجيل إيجار مركبة</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div><label id="rental-vehicle-label" htmlFor="rental-vehicle" className="mb-1 block text-sm font-medium">المركبة</label>
          <Select value={vehicleId} onValueChange={setVehicleId}><SelectTrigger id="rental-vehicle"><SelectValue placeholder="اختر المركبة" /></SelectTrigger><SelectContent>{vehicles.filter((v) => v.type === 'motorcycle').map((v) => <SelectItem key={v.id} value={v.id}>{v.plate_number}</SelectItem>)}</SelectContent></Select>
        </div>
        <div><label id="rental-lessor-label" htmlFor="rental-lessor" className="mb-1 block text-sm font-medium">الشركة أو المؤجر</label><Input id="rental-lessor" value={lessorName} onChange={(e) => setLessorName(e.target.value)} /></div>
        <div><label id="rental-start-label" htmlFor="rental-start" className="mb-1 block text-sm font-medium">بداية الإيجار</label><Input id="rental-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">يبقى الإيجار جاريًا حتى تسجل إعادة الدباب.</p></div>
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>إلغاء</Button><Button onClick={save} disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'تسجيل الإيجار'}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function ReturnRentalAssignmentDialog({ rental, onClose, onSaved }: Readonly<{ rental: { id: string; lessor_name: string; vehicles?: { plate_number?: string } | null } | null; onClose: () => void; onSaved: () => void }>) {
  const [returnedAt, setReturnedAt] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (rental) setReturnedAt(format(new Date(), "yyyy-MM-dd'T'HH:mm")); }, [rental]);
  const save = async () => { if (!rental) return; setSaving(true); try { await vehicleService.closeRentalAssignment(rental.id, new Date(returnedAt).toISOString()); toast.success('تم تسجيل إعادة الدباب من الإيجار'); onSaved(); onClose(); } catch (error) { toast.error('تعذّر تسجيل الإعادة', { description: getErrorMessage(error) }); } finally { setSaving(false); } };
  return <Dialog open={Boolean(rental)} onOpenChange={(value) => !value && onClose()}><DialogContent dir="rtl" className="max-w-sm"><DialogHeader><DialogTitle>إعادة دباب من الإيجار</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">{rental?.vehicles?.plate_number ?? '—'} — {rental?.lessor_name}</p><div><label id="rental-return-label" htmlFor="rental-return" className="mb-1 block text-sm font-medium">تاريخ ووقت الإعادة</label><Input id="rental-return" type="datetime-local" value={returnedAt} onChange={(e) => setReturnedAt(e.target.value)} /></div><DialogFooter><Button variant="outline" onClick={onClose}>إلغاء</Button><Button onClick={save} disabled={saving}>تسجيل الإعادة</Button></DialogFooter></DialogContent></Dialog>;
}
