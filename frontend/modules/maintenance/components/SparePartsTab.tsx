import { scrollRegionProps } from '@shared/components/ui/table-scroll-region';
import { BaseInput } from '@shared/components/ui/base-input';
import { formatStandardDateTime } from '@shared/lib/formatters';

import { useMemo, useState } from 'react';
import { Edit, Trash2, Search, Package, AlertTriangle, ShoppingCart, FileText, Paperclip, X, Save } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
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
import { Skeleton } from '@shared/components/ui/skeleton';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useSpareParts, useInvalidateMaintenanceQueries } from '@modules/maintenance/hooks/useMaintenanceData';
import * as maintenanceService from '@services/maintenanceService';
import type { SparePart } from '@services/maintenanceService';
import { storageService } from '@services/storageService';
import { getErrorMessage } from '@services/serviceError';
import { InvoiceUploadModal } from '@modules/maintenance/components/InvoiceUploadModal';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { DateRangeField } from '@shared/components/DateRangeField';
import { useTl } from '@app/i18n/literals';

// ── Types ────────────────────────────────────────────────────────────────────

type PurchaseForm = {
  name_ar: string;
  part_number: string;
  quantity: string;       // كمية الشراء
  unit_cost: string;      // سعر الشراء وقت الشراء
  unit: string;
  supplier: string;
  notes: string;
};

const purchaseFormFrom = (part: SparePart): PurchaseForm => ({
  name_ar: part.name_ar,
  part_number: part.part_number ?? '',
  quantity: String(part.stock_quantity),
  unit_cost: String(part.unit_cost),
  unit: part.unit,
  supplier: part.supplier ?? '',
  notes: part.notes ?? '',
});

const emptyPurchase = (): PurchaseForm => ({
  name_ar: '',
  part_number: '',
  quantity: '1',
  unit_cost: '',
  unit: 'قطعة',
  supplier: '',
  notes: '',
});

// ── Sub-components ────────────────────────────────────────────────────────────

function StockBadge({ qty, minAlert }: Readonly<{ qty: number; minAlert: number }>) {
  const tl = useTl();
  const isLow = qty < minAlert;
  const isEmpty = qty <= 0;
  if (isEmpty) return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-destructive/10 text-destructive ">{tl('نفد المخزون')}</span>;
  if (isLow) return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-warning/10 text-foreground ">{tl('مخزون منخفض')}</span>;
  return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-success/10 text-success ">{tl('متوفر')}</span>;
}

// ── Add/Edit Purchase Modal ───────────────────────────────────────────────────

/**
 * Form state that resets whenever the dialog opens or switches part. This used to call
 * setForm inside useMemo (a state update hidden in a memo); React's supported form of
 * "adjust state when a prop changes" compares against the last-seen props during render.
 */
function usePurchaseForm(open: boolean, editing: SparePart | null) {
  const [form, setForm] = useState<PurchaseForm>(emptyPurchase);
  const [formSource, setFormSource] = useState<{ open: boolean; editing: SparePart | null }>({ open: false, editing: null });
  if (formSource.open !== open || formSource.editing !== editing) {
    setFormSource({ open, editing });
    if (open) setForm(editing ? purchaseFormFrom(editing) : emptyPurchase());
  }
  return [form, setForm] as const;
}

type Translate = ReturnType<typeof useTl>;

type PurchaseValidation =
  | { error: string }
  | { payload: Parameters<typeof maintenanceService.createSparePart>[0] };

/** A trimmed optional text field, or null when it is blank. */
const trimmedOrNull = (value: string) => value.trim() || null;

/** A parsed non-negative amount, or null when the input is not one. */
function parseAmount(value: string): number | null {
  const amount = Number.parseFloat(value);
  return Number.isNaN(amount) || amount < 0 ? null : amount;
}

/** Validates the form and builds the spare-part payload, or returns the error to show. */
function validatePurchase(form: PurchaseForm, tl: Translate): PurchaseValidation {
  if (!form.name_ar.trim()) return { error: tl('أدخل اسم القطعة') };
  const qty = parseAmount(form.quantity);
  if (qty === null) return { error: tl('أدخل كمية صحيحة') };
  const cost = parseAmount(form.unit_cost);
  if (cost === null) return { error: tl('أدخل سعر شراء صحيح') };
  return {
    payload: {
      name_ar: form.name_ar.trim(),
      part_number: trimmedOrNull(form.part_number),
      stock_quantity: qty,
      unit_cost: cost,
      unit: form.unit || 'قطعة',
      supplier: trimmedOrNull(form.supplier),
      notes: trimmedOrNull(form.notes),
      min_stock_alert: 5,
    },
  };
}

function PurchaseSaveLabel({ saving, isEdit }: Readonly<{ saving: boolean; isEdit: boolean }>) {
  const tl = useTl();
  if (saving) return <>{tl('جاري الحفظ…')}</>;
  return <><Save size={14} aria-hidden />{' '}{isEdit ? tl('حفظ التعديلات') : tl('إضافة للمخزون')}</>;
}

/** Running total under the price field while recording a new purchase. */
function PurchaseTotalHint({ quantity, unitCost }: Readonly<{ quantity: string; unitCost: string }>) {
  const tl = useTl();
  if (!quantity || !unitCost) return null;
  const total = Number.parseFloat(quantity) * Number.parseFloat(unitCost);
  return (
    <p className="text-xs text-muted-foreground">
      {tl('الإجمالي: {{value}} ر.س', { value: total.toLocaleString('en-US') })}
    </p>
  );
}

export function PurchaseModal({
  open,
  onOpenChange,
  editing,
  onSaved,
}: Readonly<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: SparePart | null;
  onSaved: () => void;
}>) {
  const tl = useTl();
  const { toast } = useToast();
  const [form, setForm] = usePurchaseForm(open, editing);
  const [saving, setSaving] = useState(false);

  const set = (field: keyof PurchaseForm, val: string) =>
    setForm(prev => ({ ...prev, [field]: val }));

  const handleSave = async () => {
    const result = validatePurchase(form, tl);
    if ('error' in result) { toast({ title: result.error, variant: 'destructive' }); return; }

    setSaving(true);
    try {
      if (editing) {
        await maintenanceService.updateSparePart(editing.id, result.payload);
        toast({ title: tl('تم تحديث القطعة') });
      } else {
        await maintenanceService.createSparePart(result.payload);
        toast({ title: tl('تم إضافة القطعة للمخزون') });
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast({ title: tl('خطأ'), description: (err as Error).message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const isEdit = Boolean(editing);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart size={18} className="text-primary" />
            {isEdit ? tl('تعديل قطعة الغيار') : tl('تسجيل شراء قطعة غيار')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="spare-part-name">{tl('اسم القطعة')}{' '}<span className="text-destructive">*</span></Label>
            <Input
              id="spare-part-name"
              required
              placeholder={tl('مثال: فلتر زيت، إطار خلفي، بطارية 70 أمبير…')}
              value={form.name_ar}
              onChange={e => set('name_ar', e.target.value)}
            />
          </div>

          {/* Quantity + Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="spare-part-quantity">{isEdit ? tl('الكمية في المخزون') : tl('الكمية المشتراة')} <span className="text-destructive">*</span></Label>
              <Input
                id="spare-part-quantity"
                required
                type="number"
                min="0"
                step="1"
                placeholder={tl('مثال: 4')}
                value={form.quantity}
                onChange={e => set('quantity', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spare-part-unit">{tl('وحدة القياس')}</Label>
              <Select value={form.unit} onValueChange={value => set('unit', value)}>
                <SelectTrigger id="spare-part-unit" aria-label={tl('وحدة القياس')} className="h-10 w-full text-sm">
                  <SelectValue placeholder={tl('وحدة القياس')} />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {['قطعة', 'لتر', 'كيلو', 'متر', 'زوج', 'طقم'].map(unit => (
                    <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Price + Part Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="spare-part-price">
                {isEdit ? tl('سعر الوحدة (ر.س)') : tl('سعر الشراء للوحدة (ر.س)')}
                <span className="text-destructive"> *</span>
              </Label>
              <Input
                id="spare-part-price"
                required
                type="number"
                min="0"
                step="0.01"
                placeholder={tl('مثال: 35.00')}
                value={form.unit_cost}
                onChange={e => set('unit_cost', e.target.value)}
              />
              {!isEdit && <PurchaseTotalHint quantity={form.quantity} unitCost={form.unit_cost} />}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spare-part-number">{tl('رقم القطعة (اختياري)')}</Label>
              <Input
                id="spare-part-number"
                placeholder={tl('مثال: OIL-4L-5W30')}
                value={form.part_number}
                onChange={e => set('part_number', e.target.value)}
              />
            </div>
          </div>

          {/* Supplier */}
          <BaseInput label={tl('المورد / مكان الشراء')} placeholder={tl('مثال: شركة الغانم، سوق قطع الغيار…')}
              value={form.supplier}
              onChange={e => set('supplier', e.target.value)} />

          {/* Notes */}
          <BaseInput label={tl('ملاحظات')} placeholder={tl('أي ملاحظات إضافية…')}
              value={form.notes}
              onChange={e => set('notes', e.target.value)} />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tl('إلغاء')}</Button>
          <Button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5">
            <PurchaseSaveLabel saving={saving} isEdit={isEdit} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function SparePartsTab() {
  const tl = useTl();
  const { permissions } = usePermissions('maintenance');
  const { toast } = useToast();
  const invalidate = useInvalidateMaintenanceQueries();
  const q = useSpareParts();
  const rows = useMemo(() => q.data ?? [], [q.data]);

  const [search, setSearch] = usePersistentState('table:spare-parts:search:v1', '', isStringValue);
  const [dateFrom, setDateFrom] = usePersistentState('table:spare-parts:date-from:v1', '', isStringValue);
  const [dateTo, setDateTo] = usePersistentState('table:spare-parts:date-to:v1', '', isStringValue);
  const [modalOpen, setModalOpen] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editing, setEditing] = useState<SparePart | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SparePart | null>(null);
  const [deleting, setDeleting] = useState(false);

  const viewInvoice = async (part: SparePart) => {
    if (!part.invoice_attachment_url) return;
    try {
      const url = await storageService.createSignedUrl('invoice-attachments', part.invoice_attachment_url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({ title: tl('تعذر فتح صورة الفاتورة'), description: getErrorMessage(err), variant: 'destructive' });
    }
  };

  const filtered = useMemo(() => {
    let result = rows;
    const t = search.trim().toLowerCase();
    if (t) {
      result = result.filter(p =>
        [p.name_ar, p.part_number ?? '', p.supplier ?? '', p.invoice_number ?? ''].join(' ').toLowerCase().includes(t)
      );
    }
    if (dateFrom) {
      result = result.filter(p => {
        const d = p.invoice_date || (p.created_at ? p.created_at.substring(0, 10) : '');
        return d && d >= dateFrom;
      });
    }
    if (dateTo) {
      result = result.filter(p => {
        const d = p.invoice_date || (p.created_at ? p.created_at.substring(0, 10) : '');
        return d && d <= dateTo;
      });
    }
    return result;
  }, [rows, search, dateFrom, dateTo]);
  const hasActiveFilters = Boolean(search.trim() || dateFrom || dateTo);
  const resetFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
  };

  const summary = useMemo(() => {
    const low = rows.filter(p => Number(p.stock_quantity) < Number(p.min_stock_alert ?? 5) && Number(p.stock_quantity) > 0).length;
    const empty = rows.filter(p => Number(p.stock_quantity) <= 0).length;
    const value = rows.reduce((s, p) => s + Number(p.stock_quantity) * Number(p.unit_cost), 0);
    return { total: rows.length, low, empty, value };
  }, [rows]);

  const openEdit = (p: SparePart) => { setEditing(p); setModalOpen(true); };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await maintenanceService.deleteSparePart(deleteTarget.id);
      toast({ title: tl('تم حذف القطعة من المخزون') });
      invalidate();
    } catch (err) {
      toast({ title: tl('خطأ'), description: (err as Error).message, variant: 'destructive' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  if (q.isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
    );
  }

  if (q.isError) {
    return (
      <div className="space-y-4">
        <QueryErrorRetry
          error={q.error}
          isFetching={q.isFetching}
          onRetry={() => q.refetch().catch(() => {})}
          title={tl('تعذر تحميل قطع الغيار')}
          hint={tl('تحقق من الاتصال بالإنترنت أو أعد المحاولة.')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-card border border-border/60 rounded-xl p-3 text-center">
          <p className="text-xl font-bold font-mono tabular-nums text-foreground">{summary.total}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{tl('إجمالي الأصناف')}</p>
        </div>
        <div className="bg-card border border-border/60 rounded-xl p-3 text-center">
          <p className="text-xl font-bold font-mono tabular-nums text-primary">{summary.value.toLocaleString('en-US')}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{tl('قيمة المخزون (ر.س)')}</p>
        </div>
        <div className="bg-card border border-warning/30 rounded-xl p-3 text-center">
          <p className="text-xl font-bold font-mono tabular-nums text-warning">{summary.low}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{tl('مخزون منخفض')}</p>
        </div>
        <div className="bg-card border border-destructive/30 rounded-xl p-3 text-center">
          <p className="text-xl font-bold font-mono tabular-nums text-destructive">{summary.empty}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{tl('نفد المخزون')}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:flex-1">
          <div className="relative w-full sm:w-72">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={tl('بحث بالقطعة أو المورد أو رقم الفاتورة…')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            className="ps-8"
            />
          </div>
          {/* الحقلان كانا مفصولين بزر المسح والعدّاد بينهما، فيقرأ الشريط كحقلين
              غير مرتبطين. المنتقي الواحد يجعل الفترة وحدة واحدة كما هي فعلاً. */}
          <DateRangeField
            from={dateFrom}
            to={dateTo}
            onChange={({ from, to }) => { setDateFrom(from); setDateTo(to); }}
            className="w-full shrink-0 sm:w-56"
          />
          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="sm" className="gap-1.5 shrink-0" onClick={resetFilters}>
              <X size={14} />{' '}{tl('مسح')}
            </Button>
          )}
          <span className="shrink-0 text-xs font-medium text-foreground whitespace-nowrap">
            {tl('{{value}} من {{value2}}', { value: filtered.length.toLocaleString('en-US'), value2: rows.length.toLocaleString('en-US') })}
          </span>
        </div>
        {permissions.can_edit && (
          <div className="flex gap-2 shrink-0">
            <Button onClick={() => setInvoiceModalOpen(true)} className="gap-1.5">
              <FileText size={16} />{' '}{tl('إضافة فاتورة وقطع غيار')}
            </Button>
          </div>
        )}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Package size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-semibold">{hasActiveFilters ? tl('لا توجد نتائج مطابقة') : tl('المخزون فارغ')}</p>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={resetFilters}>
              {tl('مسح الفلاتر')}
            </Button>
          )}
          {!hasActiveFilters && permissions.can_edit && (
            <p className="text-sm mt-1">{tl('أضف فاتورة أولاً، ثم سجّل بنودها في المخزون.')}</p>
          )}
        </div>
      ) : (
        <SparePartsTable parts={filtered} permissions={permissions} onViewInvoice={viewInvoice} onEdit={openEdit} onDelete={setDeleteTarget} />
      )}

      {/* Purchase Modal */}
      <PurchaseModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        editing={editing}
        onSaved={invalidate}
      />

      {/* Invoice Upload Modal */}
      <InvoiceUploadModal
        open={invoiceModalOpen}
        onOpenChange={setInvoiceModalOpen}
        onSaved={invalidate}
      />

      {/* Delete Confirm */}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={v => !v && setDeleteTarget(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('حذف قطعة الغيار')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tl('هل أنت متأكد من حذف "')}{deleteTarget?.name_ar}{tl('" من المخزون؟ إذا كانت مستخدمة في صيانات سابقة، لن يمكن حذفها.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? tl('جاري الحذف…') : tl('نعم، احذف')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SparePartsTableHeader({ showActions }: Readonly<{ showActions: boolean }>) {
  const tl = useTl();
  return (
            <thead className="bg-muted/50">
              <tr className="text-start">
                <th className="min-w-[220px] py-3 px-1.5 font-semibold text-muted-foreground">{tl('اسم القطعة')}</th>
                <th className="table-col-compact py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('الكمية')}</th>
                <th className="table-col-compact py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('سعر الوحدة')}</th>
                <th className="py-3 px-1.5 font-semibold text-muted-foreground text-center hidden sm:table-cell">{tl('المورد')}</th>
                <th className="table-col-compact py-3 px-1.5 font-semibold text-muted-foreground text-center">{tl('الحالة')}</th>
                {showActions && (
                  <th className="py-3 px-1.5 w-20" />
                )}
              </tr>
            </thead>
  );
}

type StockTableActions = Readonly<{
  permissions: Pick<ReturnType<typeof usePermissions>['permissions'], 'can_edit' | 'can_delete'>;
  onViewInvoice: (part: SparePart) => void;
  onEdit: (part: SparePart) => void;
  onDelete: (part: SparePart) => void;
}>;

type StockRowProps = StockTableActions & Readonly<{ part: SparePart }>;

function SparePartsTable({ parts, ...actions }: StockTableActions & Readonly<{ parts: SparePart[] }>) {
  const tl = useTl();
  return (
    <div className="border border-border/60 rounded-xl overflow-x-auto" {...scrollRegionProps(tl('المخزون'))}>
      <table className="data-table w-full min-w-[640px] text-sm">
        <SparePartsTableHeader showActions={actions.permissions.can_edit || actions.permissions.can_delete} />
        <tbody className="divide-y divide-border/50">
          {parts.map(part => <SparePartRow key={part.id} part={part} {...actions} />)}
        </tbody>
      </table>
    </div>
  );
}

function SparePartRow({ part, ...actions }: StockRowProps) {
  const tl = useTl();
  const isLow = Number(part.stock_quantity) < Number(part.min_stock_alert ?? 5);
  return (
    <tr className={`hover:bg-muted/20 transition-colors ${isLow ? 'bg-warning/30 ' : ''}`}>
      <SparePartNameCell part={part} isLow={isLow} onViewInvoice={actions.onViewInvoice} />
      <td className="py-3 px-1.5 text-center">
        <span className="font-bold text-foreground">{Number(part.stock_quantity).toLocaleString('en-US')}</span>
        <span className="text-xs text-muted-foreground ms-1">{part.unit}</span>
      </td>
      <td className="py-3 px-1.5 text-center">
        <span className="font-semibold text-foreground">{Number(part.unit_cost).toLocaleString('en-US')}</span>
        <span className="text-xs text-muted-foreground ms-1">{tl('ر.س')}</span>
      </td>
      <td className="py-3 px-1.5 text-center hidden sm:table-cell text-muted-foreground text-xs">{part.supplier ?? '—'}</td>
      <td className="py-3 px-1.5 text-center">
        <StockBadge qty={Number(part.stock_quantity)} minAlert={Number(part.min_stock_alert ?? 5)} />
      </td>
      <SparePartActionsCell part={part} {...actions} />
    </tr>
  );
}

function SparePartNameCell({ part, isLow, onViewInvoice }: Readonly<{
  part: SparePart;
  isLow: boolean;
  onViewInvoice: StockTableActions['onViewInvoice'];
}>) {
  return (
    <td className="py-3 px-1.5">
      <div className="flex w-[260px] items-center gap-2 whitespace-normal break-words sm:w-auto sm:min-w-[220px]">
        {isLow && <AlertTriangle size={14} className="text-warning shrink-0" />}
        <SparePartNameDetails part={part} onViewInvoice={onViewInvoice} />
      </div>
    </td>
  );
}

function SparePartNameDetails({ part, onViewInvoice }: Readonly<Pick<StockRowProps, 'part' | 'onViewInvoice'>>) {
  return (
    <div>
      <p className="font-medium text-foreground">{part.name_ar}</p>
      {part.part_number && <p className="text-xs text-muted-foreground font-mono">{part.part_number}</p>}
      <SparePartInvoiceMeta part={part} onViewInvoice={onViewInvoice} />
    </div>
  );
}

function SparePartInvoiceMeta({ part, onViewInvoice }: Readonly<Pick<StockRowProps, 'part' | 'onViewInvoice'>>) {
  const tl = useTl();
  if (!part.invoice_number) return null;
  return (
    <p className="text-xs text-muted-foreground mt-0.5">
      {tl('فاتورة #{{invoice_number}}', { invoice_number: part.invoice_number })}
      {part.invoice_date && ` · ${formatStandardDateTime(part.invoice_date)}`}
      {part.invoice_attachment_url && (
        <Button variant="ghost" type="button" onClick={() => onViewInvoice(part)}
          className="inline-flex items-center gap-0.5 text-primary hover:underline ms-1" title={tl('عرض صورة الفاتورة')}>
          <Paperclip size={11} />{' '}{tl('عرض')}
        </Button>
      )}
    </p>
  );
}

function SparePartActionsCell({ part, permissions, onEdit, onDelete }: StockRowProps) {
  const tl = useTl();
  if (!permissions.can_edit && !permissions.can_delete) return null;
  return (
    <td className="py-3 px-1.5">
      <div className="flex items-center justify-center gap-1">
        {permissions.can_edit && (
          <Button variant="ghost" type="button" onClick={() => onEdit(part)}
            className="text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded hover:bg-muted" title={tl('تعديل')}>
            <Edit size={13} />
          </Button>
        )}
        {permissions.can_delete && (
          <Button variant="ghost" type="button" onClick={() => onDelete(part)}
            className="text-muted-foreground hover:text-destructive transition-colors p-1.5 rounded hover:bg-muted" title={tl('حذف')}>
            <Trash2 size={13} className="text-destructive" />
          </Button>
        )}
      </div>
    </td>
  );
}
