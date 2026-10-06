import { BaseInput } from '@shared/components/ui/base-input';
import { useEffect, useId, useRef, useState } from 'react';
import { FileText, Plus, Trash2, UploadCloud, Save } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { useToast } from '@shared/hooks/use-toast';
import { storageService } from '@services/storageService';
import * as maintenanceService from '@services/maintenanceService';
import { getErrorMessage } from '@services/serviceError';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@shared/components/ui/alert-dialog';

type DraftRow = { id: string; name: string; quantity: string; unitPrice: string };

const emptyRow = (): DraftRow => ({
  id: crypto.randomUUID(),
  name: '',
  quantity: '1',
  unitPrice: '',
});

export function InvoiceUploadModal({
  open,
  onOpenChange,
  onSaved,
}: Readonly<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}>) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const invoiceNumberId = useId();

  const [file, setFile] = useState<File | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const hasUnsavedChanges = Boolean(file || invoiceNumber || invoiceDate || supplier || rows.length);

  useEffect(() => {
    if (!open || !hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [open, hasUnsavedChanges]);

  const reset = () => {
    setFile(null);
    setInvoiceNumber('');
    setInvoiceDate('');
    setSupplier('');
    setRows([]);
  };

  const close = () => {
    reset();
    setDiscardDialogOpen(false);
    onOpenChange(false);
  };

  const requestClose = () => {
    if (saving) return;
    if (hasUnsavedChanges) {
      setDiscardDialogOpen(true);
      return;
    }
    close();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setFile(picked);
    if (picked) {
      setRows([emptyRow()]);
    } else {
      setRows([]);
    }
  };

  const setRow = (idx: number, field: keyof DraftRow, val: string) =>
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));

  const addRow = () => setRows(prev => [...prev, emptyRow()]);
  const removeRow = (idx: number) => setRows(prev => prev.filter((_, i) => i !== idx));

  const totalAmount = rows.reduce(
    (sum, r) => sum + (Number.parseFloat(r.quantity) || 0) * (Number.parseFloat(r.unitPrice) || 0),
    0
  );

  const handleSave = async () => {
    if (!file) {
      toast({ title: 'أرفق ملف الفاتورة أولاً', variant: 'destructive' });
      return;
    }
    if (!invoiceNumber.trim() || !invoiceDate || !supplier.trim()) {
      toast({ title: 'أكمل رقم الفاتورة وتاريخها والمورد', variant: 'destructive' });
      return;
    }
    const validRows = rows.filter(r => r.name.trim() && Number.parseFloat(r.quantity) > 0);
    if (validRows.length === 0 || validRows.some(r => Number.parseFloat(r.unitPrice) < 0 || !r.unitPrice.trim())) {
      toast({ title: 'أضف صنفاً واحداً على الأقل باسم وكمية صحيحة', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const ext = file.name.split('.').pop() ?? 'jpg';
      const randomPart = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
      const fileName = `${Date.now()}-${randomPart}.${ext}`;
      const invoiceAttachmentUrl = await storageService.uploadFile('invoice-attachments', fileName, file);

      await maintenanceService.createMaintenanceInvoiceWithItems({
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        supplier,
        attachment_url: invoiceAttachmentUrl,
        items: validRows.map((row) => ({
          name_ar: row.name,
          quantity: Number.parseFloat(row.quantity),
          unit_cost: Number.parseFloat(row.unitPrice),
        })),
      });

      toast({ title: `تمت إضافة ${validRows.length} صنف للمخزون`, description: 'تم ربط كل صنف برقم الفاتورة المدخل.' });
      onSaved();
      close();
    } catch (err) {
      toast({ title: 'خطأ أثناء الحفظ', description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={v => (v ? onOpenChange(true) : requestClose())}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText size={18} className="text-primary" />
            رفع فاتورة صيانة وإضافة البنود يدوياً
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* File picker */}
          <div className="space-y-1.5">
            <Label>ملف الفاتورة <span className="text-destructive">*</span></Label>
            <Button variant="ghost"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-border rounded-lg p-4 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
            >
              <UploadCloud size={16} />
              {file ? file.name : 'اضغط لاختيار ملف الفاتورة'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Invoice meta */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={invoiceNumberId}>رقم الفاتورة <span className="text-destructive">*</span></Label>
              <Input id={invoiceNumberId} name="invoice_number" spellCheck="false" required aria-label="رقم الفاتورة" placeholder="مثال: INV-2026-014" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
            </div>
            <BaseInput label="تاريخ الفاتورة *" required type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
            <BaseInput label="المورد *" required placeholder="اسم المحل / الشركة" value={supplier} onChange={e => setSupplier(e.target.value)} />
          </div>

          {/* Line items table */}
          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>بنود الفاتورة (راجع وعدّل قبل الحفظ)</Label>
                <Button type="button" variant="outline" size="sm" onClick={addRow} className="gap-1">
                  <Plus size={13} /> إضافة صنف
                </Button>
              </div>
              <div className="border border-border/60 rounded-lg overflow-hidden">
                <table data-sort-managed className="data-table data-table-compact w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-right">
                      <th className="p-2 font-semibold text-muted-foreground">اسم القطعة</th>
                      <th className="p-2 font-semibold text-muted-foreground w-20">الكمية</th>
                      <th className="p-2 font-semibold text-muted-foreground w-24">السعر</th>
                      <th className="p-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {rows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-1.5">
                          <Input aria-label={`اسم قطعة البند ${idx + 1}`} value={row.name} onChange={e => setRow(idx, 'name', e.target.value)} placeholder="اسم القطعة" />
                        </td>
                        <td className="p-1.5">
                          <Input aria-label={`كمية البند ${idx + 1}`} type="number" min="0" step="1" value={row.quantity} onChange={e => setRow(idx, 'quantity', e.target.value)} />
                        </td>
                        <td className="p-1.5">
                          <Input aria-label={`سعر البند ${idx + 1}`} type="number" min="0" step="0.01" value={row.unitPrice} onChange={e => setRow(idx, 'unitPrice', e.target.value)} />
                        </td>
                        <td className="p-1.5 text-center">
                          <Button variant="ghost" type="button" aria-label={`حذف البند ${idx + 1}`} onClick={() => removeRow(idx)} className="text-muted-foreground hover:text-destructive p-1 rounded hover:bg-muted">
                            <Trash2 size={13} className="text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground text-left">
                إجمالي الفاتورة المدخل: <span className="font-semibold text-foreground">{totalAmount.toLocaleString('en-US')}</span> ر.س
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={requestClose} disabled={saving}>إلغاء</Button>
          <Button onClick={handleSave} disabled={saving || rows.length === 0} className="flex items-center gap-1.5">
            {saving ? 'جاري الحفظ...' : <><Save size={14} aria-hidden /> إضافة الأصناف للمخزون</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
      <AlertDialogContent dir="rtl" className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>تجاهل تغييرات الفاتورة؟</AlertDialogTitle>
          <AlertDialogDescription>لم تُحفظ هذه الفاتورة. إغلاقها الآن سيحذف المدخلات والبنود المضافة.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>متابعة التعديل</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={close}>تجاهل التغييرات</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
