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
import { useTl } from '@app/i18n/literals';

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
  const tl = useTl();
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
  const hasUnsavedChanges = [file, invoiceNumber, invoiceDate, supplier, rows.length].some(Boolean);

  useEffect(() => {
    if (!open || !hasUnsavedChanges) return undefined;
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
      toast({ title: tl('أرفق ملف الفاتورة أولاً'), variant: 'destructive' });
      return;
    }
    if (!invoiceNumber.trim() || !invoiceDate || !supplier.trim()) {
      toast({ title: tl('أكمل رقم الفاتورة وتاريخها والمورد'), variant: 'destructive' });
      return;
    }
    const validRows = rows.filter(r => r.name.trim() && Number.parseFloat(r.quantity) > 0);
    if (validRows.length === 0 || validRows.some(r => Number.parseFloat(r.unitPrice) < 0 || !r.unitPrice.trim())) {
      toast({ title: tl('أضف صنفاً واحداً على الأقل باسم وكمية صحيحة'), variant: 'destructive' });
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

      toast({ title: tl('تمت إضافة {{validRowsCount}} صنف للمخزون', { validRowsCount: validRows.length }), description: tl('تم ربط كل صنف برقم الفاتورة المدخل.') });
      onSaved();
      close();
    } catch (err) {
      toast({ title: tl('خطأ أثناء الحفظ'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const itemRows = rows.map((row, idx) => (
    <tr key={row.id}>
      <td className="p-1.5">
        <Input aria-label={tl('اسم قطعة البند {{value}}', { value: idx + 1 })} value={row.name} onChange={e => setRow(idx, 'name', e.target.value)} placeholder={tl('اسم القطعة')} />
      </td>
      <td className="p-1.5">
        <Input aria-label={tl('كمية البند {{value}}', { value: idx + 1 })} type="number" min="0" step="1" value={row.quantity} onChange={e => setRow(idx, 'quantity', e.target.value)} />
      </td>
      <td className="p-1.5">
        <Input aria-label={tl('سعر البند {{value}}', { value: idx + 1 })} type="number" min="0" step="0.01" value={row.unitPrice} onChange={e => setRow(idx, 'unitPrice', e.target.value)} />
      </td>
      <td className="p-1.5 text-center">
        <Button variant="ghost" type="button" aria-label={tl('حذف البند {{value}}', { value: idx + 1 })} onClick={() => removeRow(idx)} className="text-muted-foreground hover:text-destructive p-1 rounded hover:bg-muted">
          <Trash2 size={13} className="text-destructive" />
        </Button>
      </td>
    </tr>
  ));

  const itemsHeader = (
    <thead className="bg-muted/50">
      <tr className="text-start">
        <th className="py-2 px-1.5 font-semibold text-muted-foreground">{tl('اسم القطعة')}</th>
        <th className="table-col-compact py-2 px-1.5 font-semibold text-muted-foreground w-20">{tl('الكمية')}</th>
        <th className="py-2 px-1.5 font-semibold text-muted-foreground w-24">{tl('السعر')}</th>
        <th className="py-2 px-1.5 w-8" />
      </tr>
    </thead>
  );

  const itemsSection = (
    rows.length > 0 && (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>{tl('بنود الفاتورة (راجع وعدّل قبل الحفظ)')}</Label>
          <Button type="button" variant="outline" size="sm" onClick={addRow} className="gap-1">
            <Plus size={13} />{' '}{tl('إضافة صنف')}
          </Button>
        </div>
        <div className="border border-border/60 rounded-lg overflow-hidden">
          <table data-sort-managed className="data-table data-table-compact w-full text-sm">
            {itemsHeader}
            <tbody className="divide-y divide-border/50">
              {itemRows}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground text-end">
          {tl('إجمالي الفاتورة المدخل:')}{' '}<span className="font-semibold text-foreground">{totalAmount.toLocaleString('en-US')}</span>{' '}{tl('ر.س')}
        </p>
      </div>
    )
  );

  const filePicker = (
    <div className="space-y-1.5">
      <Label>{tl('ملف الفاتورة')}{' '}<span className="text-destructive">*</span></Label>
      <Button variant="ghost"
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full border-2 border-dashed border-border rounded-lg p-4 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
      >
        <UploadCloud size={16} />
        {file ? file.name : tl('اضغط لاختيار ملف الفاتورة')}
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );

  const invoiceMetadata = (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={invoiceNumberId}>{tl('رقم الفاتورة')}{' '}<span className="text-destructive">*</span></Label>
        <Input id={invoiceNumberId} name="invoice_number" spellCheck="false" required aria-label={tl('رقم الفاتورة')} placeholder={tl('مثال: INV-2026-014')} value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
      </div>
      <BaseInput label={tl('تاريخ الفاتورة *')} required type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
      <BaseInput label={tl('المورد *')} required placeholder={tl('اسم المحل / الشركة')} value={supplier} onChange={e => setSupplier(e.target.value)} />
    </div>
  );

  const invoiceHeader = (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <FileText size={18} className="text-primary" />
        {tl('رفع فاتورة صيانة وإضافة البنود يدوياً')}
      </DialogTitle>
    </DialogHeader>
  );

  const invoiceFooter = (
    <DialogFooter className="gap-2">
      <Button variant="outline" onClick={requestClose} disabled={saving}>{tl('إلغاء')}</Button>
      <Button onClick={handleSave} disabled={saving || rows.length === 0} className="flex items-center gap-1.5">
        {saving ? tl('جاري الحفظ…') : <><Save size={14} aria-hidden />{' '}{tl('إضافة الأصناف للمخزون')}</>}
      </Button>
    </DialogFooter>
  );

  const discardDialog = (
    <AlertDialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
      <AlertDialogContent dir="rtl" className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{tl('تجاهل تغييرات الفاتورة؟')}</AlertDialogTitle>
          <AlertDialogDescription>{tl('لم تُحفظ هذه الفاتورة. إغلاقها الآن سيحذف المدخلات والبنود المضافة.')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tl('متابعة التعديل')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={close}>{tl('تجاهل التغييرات')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={v => (v ? onOpenChange(true) : requestClose())}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" dir="rtl">
          {invoiceHeader}
          <div className="space-y-4 py-2">
            {filePicker}
            {invoiceMetadata}
            {itemsSection}
          </div>
          {invoiceFooter}
        </DialogContent>
      </Dialog>
      {discardDialog}
    </>
  );
}
