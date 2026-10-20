import { useEffect, useState } from 'react';
import { Calendar, RotateCcw, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { vehicleService } from '@services/vehicleService';
import { startDatePayload, toLocalInput } from '@modules/vehicles/lib/assignmentDates';
import { calcDuration, type Assignment } from '@modules/vehicles/types/vehicleAssignment';
import { useTl } from '@app/i18n/literals';

export const ReturnModal = ({
  open, onClose, onSaved, assignment,
}: {
  open: boolean; onClose: () => void; onSaved: () => void; assignment: Assignment | null;
}) => {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const nowStr = () => {
    const d = new Date();
    return `${format(d, 'yyyy-MM-dd')}T${format(d, 'HH:mm')}`;
  };
  const [returnedAt, setReturnedAt] = useState(nowStr());

  useEffect(() => { if (open) setReturnedAt(nowStr()); }, [open]);

  const handleSave = async () => {
    if (!assignment) return;
    setSaving(true);
    try {
      const rt = new Date(returnedAt);
      await vehicleService.updateAssignment(assignment.id, {
        returned_at: rt.toISOString(),
        end_date: format(rt, 'yyyy-MM-dd'),
      });
      toast({ title: tl('تم تسجيل الإعادة بنجاح') });
      onSaved(); onClose();
    } catch (e) {
      logError('[VehicleAssignment] save failed', e);
      const message = getErrorMessage(e, tl('حدث خطأ غير متوقع'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw size={18} className="text-success" />
            {tl('تسجيل إعادة المركبة')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="bg-muted/40 rounded-lg p-3 text-sm">
            <div><span className="text-muted-foreground">{tl('المركبة:')}{' '}</span><span className="font-bold">{assignment?.vehicles?.plate_number}</span></div>
            <div><span className="text-muted-foreground">{tl('المندوب:')}{' '}</span><span className="font-bold">{assignment?.employees?.name}</span></div>
            <div><span className="text-muted-foreground">{tl('مدة الاستخدام:')}{' '}</span><span className="font-bold text-primary">{calcDuration(assignment?.start_at || null, null)}</span></div>
          </div>
          <div>
            <label id="return-date-label" htmlFor="return-date" className="text-sm font-medium mb-1 block">{tl('تاريخ ووقت الإعادة')}</label>
            <Input id="return-date" type="datetime-local" value={returnedAt} onChange={e => setReturnedAt(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? tl('جاري الحفظ...') : tl('تسجيل الإعادة')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Corrects the handover date of an existing record. Needed because handovers are usually
 * entered when the system is set up, long after the riders actually took the motorcycles —
 * and fuel/km imports attribute each day by this date, so a too-late date leaves earlier
 * days with no rider on record.
 */
export const EditStartDateModal = ({
  open, onClose, onSaved, assignment,
}: {
  open: boolean; onClose: () => void; onSaved: () => void; assignment: Assignment | null;
}) => {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [startAt, setStartAt] = useState('');

  useEffect(() => {
    if (open) setStartAt(toLocalInput(assignment?.start_at ?? assignment?.start_date ?? null));
  }, [open, assignment]);

  const handleSave = async () => {
    if (!assignment || !startAt) return;
    setSaving(true);
    try {
      await vehicleService.updateAssignment(assignment.id, startDatePayload(startAt));
      toast({ title: tl('تم تحديث تاريخ الاستلام') });
      onSaved(); onClose();
    } catch (e) {
      logError('[VehicleAssignment] edit start date failed', e);
      toast({ title: tl('حدث خطأ'), description: getErrorMessage(e, tl('حدث خطأ غير متوقع')), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar size={18} className="text-primary" />
            {tl('تعديل تاريخ الاستلام')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="bg-muted/40 rounded-lg p-3 text-sm">
            <div><span className="text-muted-foreground">{tl('المركبة:')}{' '}</span><span className="font-bold">{assignment?.vehicles?.plate_number}</span></div>
            <div><span className="text-muted-foreground">{tl('المندوب:')}{' '}</span><span className="font-bold">{assignment?.employees?.name}</span></div>
          </div>
          <div>
            <label id="edit-start-date-label" htmlFor="edit-start-date" className="text-sm font-medium mb-1 block">{tl('تاريخ ووقت الاستلام')}</label>
            <Input id="edit-start-date" type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              {tl('استهلاك البنزين والكيلومترات قبل هذا التاريخ لن يُحسب على هذا المندوب.')}
            </p>
          </div>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving || !startAt}>{saving ? tl('جاري الحفظ...') : tl('حفظ')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** Applies one handover date to many records at once — the setup case, where dozens of records all carry the date they were entered rather than the date the rider actually took the bike. */
export const BulkStartDateModal = ({
  open, onClose, onSaved, assignments,
}: {
  open: boolean; onClose: () => void; onSaved: () => void; assignments: Assignment[];
}) => {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [startAt, setStartAt] = useState('');

  useEffect(() => { if (open) setStartAt(''); }, [open]);

  const handleSave = async () => {
    if (!startAt || assignments.length === 0) return;
    setSaving(true);
    try {
      const payload = startDatePayload(startAt);
      const results = await Promise.allSettled(
        assignments.map((a) => vehicleService.updateAssignment(a.id, payload)),
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      const saved = results.length - failed;
      if (failed > 0) {
        toast({
          title: tl('تم التحديث مع أخطاء'),
          description: tl('نجح: {{saved}} | فشل: {{failed}}', { saved, failed }),
          variant: 'destructive',
        });
      } else {
        toast({ title: tl('تم التحديث'), description: tl('تم تحديث {{saved}} سجل', { saved }) });
      }
      onSaved(); onClose();
    } catch (e) {
      logError('[VehicleAssignment] bulk start date failed', e);
      toast({ title: tl('حدث خطأ'), description: getErrorMessage(e, tl('حدث خطأ غير متوقع')), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar size={18} className="text-primary" />
            {tl('تعديل تاريخ الاستلام لعدة سجلات')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {tl('سيُطبَّق التاريخ على')}{' '}<span className="font-bold text-foreground">{assignments.length}</span>{' '}{tl('سجل (السجلات الظاهرة حالياً حسب الفلتر والبحث).')}
          </p>
          <div>
            <label id="bulk-start-date-label" htmlFor="bulk-start-date" className="text-sm font-medium mb-1 block">{tl('تاريخ ووقت الاستلام')}</label>
            <Input id="bulk-start-date" type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving || !startAt || assignments.length === 0}>
            {saving ? tl('جاري الحفظ...') : tl('تحديث {{assignmentsCount}} سجل', { assignmentsCount: assignments.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Delete Confirm Modal ──────────────────────────────────────────────────────
export const DeleteAssignmentModal = ({
  open, onClose, onSaved, assignment,
}: {
  open: boolean; onClose: () => void; onSaved: () => void; assignment: Assignment | null;
}) => {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const handleDelete = async () => {
    if (!assignment) return;
    setSaving(true);
    try {
      await vehicleService.deleteAssignment(assignment.id);
      toast({ title: tl('تم حذف السجل بنجاح') });
      onSaved(); onClose();
    } catch (e) {
      logError('[VehicleAssignment] delete failed', e);
      const message = getErrorMessage(e, tl('حدث خطأ غير متوقع'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 size={18} className="text-destructive" />
            {tl('حذف سجل التسليم')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="bg-muted/40 rounded-lg p-3 text-sm">
            <div><span className="text-muted-foreground">{tl('المركبة:')}{' '}</span><span className="font-bold">{assignment?.vehicles?.plate_number}</span></div>
            <div><span className="text-muted-foreground">{tl('المندوب:')}{' '}</span><span className="font-bold">{assignment?.employees?.name}</span></div>
          </div>
          <p className="text-sm text-destructive">{tl('هل أنت متأكد من حذف هذا السجل؟ لا يمكن التراجع عن هذا الإجراء.')}</p>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button>
          <Button variant="destructive" onClick={handleDelete} disabled={saving}>{saving ? tl('جاري الحذف...') : tl('حذف نهائي')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
