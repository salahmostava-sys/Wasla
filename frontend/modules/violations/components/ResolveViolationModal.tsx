import { BaseInput } from '@shared/components/ui/base-input';
import type React from 'react';
import { Button } from '@shared/components/ui/button';
import { Label } from '@shared/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@shared/components/ui/dialog';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useTl } from '@app/i18n/literals';
type ResolveViolationModalProps = Readonly<{
  editDialogOpen: boolean;
  setEditDialogOpen: (open: boolean) => void;
  editForm: {
    amount: string;
    incident_date: string;
    note: string;
    apply_month: string;
    payment_status: 'unpaid' | 'paid';
  };
  setEditForm: React.Dispatch<React.SetStateAction<{
    amount: string;
    incident_date: string;
    note: string;
    apply_month: string;
    payment_status: 'unpaid' | 'paid';
  }>>;
  editSaving: boolean;
  handleSaveEdit: () => void | Promise<void>;
  perms: { can_edit: boolean; can_delete: boolean };
}>;

export default function ResolveViolationModal({
  editDialogOpen,
  setEditDialogOpen,
  editForm,
  setEditForm,
  editSaving,
  handleSaveEdit,
  perms,
}: Readonly<ResolveViolationModalProps>) {
  const tl = useTl();
  return (
    <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
      <DialogContent className="max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle>{tl('تعديل المخالفة')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <BaseInput label={tl('المبلغ (ر.س)')} type="number"
              min={0}
              value={editForm.amount}
              onChange={e => setEditForm(p => ({ ...p, amount: e.target.value }))}
              className="h-10" />

          <BaseInput label={tl('تاريخ المخالفة')} type="date"
              value={editForm.incident_date}
              onChange={e => setEditForm(p => ({ ...p, incident_date: e.target.value }))}
              className="h-10" />

          <div className="space-y-1.5">
            <Label>{tl('الحالة')}</Label>
            <Select value={editForm.payment_status} onValueChange={(val) => setEditForm(p => ({ ...p, payment_status: val === 'paid' ? 'paid' : 'unpaid' }))}>
              <SelectTrigger>
                <SelectValue placeholder={tl('اختر الحالة')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unpaid">{tl('لم يتم السداد')}</SelectItem>
                <SelectItem value="paid">{tl('تم السداد')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <BaseInput label={tl('شهر الخصم في الراتب')} type="month"
              value={editForm.apply_month}
              onChange={e => setEditForm(p => ({ ...p, apply_month: e.target.value }))}
              className="h-10" />

          <ResizableTextarea
            label={tl('ملاحظات / تفاصيل')}
            value={editForm.note}
            onChange={e => setEditForm(p => ({ ...p, note: e.target.value }))}
            resizeMode="vertical"
            minHeight={90}
          />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setEditDialogOpen(false)} disabled={editSaving}>
            {tl('إلغاء')}
          </Button>
          <Button onClick={handleSaveEdit} disabled={editSaving || !perms.can_edit}>
            {editSaving ? '...' : tl('حفظ')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
