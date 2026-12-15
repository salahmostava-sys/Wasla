import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@shared/components/ui/alert-dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Download, Eye, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { useToast } from '@shared/hooks/use-toast';
import { vehicleService } from '@services/vehicleService';
import type { Vehicle } from '@modules/vehicles/types';
import { statusLabels, typeLabels } from '@modules/vehicles/types';
import type { VehicleDocument, VehicleDocumentType } from '@services/vehicleService';
import { storageService } from '@services/storageService';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { formatCurrency } from '@shared/lib/formatters';
import { getNextMonthlyRentalDueDate } from '@shared/lib/vehicleRental';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { tl, useTl } from '@app/i18n/literals';

const DOC_TYPE_LABELS: Record<VehicleDocumentType, string> = {
  get license() { return tl('رخصة السير'); },
  get insurance() { return tl('تأمين'); },
  get registration() { return tl('استمارة/تسجيل'); },
  get authorization() { return tl('تفويض'); },
  get other() { return tl('مستند آخر'); },
};

const DOC_TYPE_OPTIONS: VehicleDocumentType[] = ['license', 'insurance', 'registration', 'authorization', 'other'];

type VehicleDetailsModalProps = {
  vehicle: Vehicle;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
};

const infoRow = (label: string, value: string) => (
  <div key={label} className="flex items-center justify-between gap-2 border-b border-border/30 py-1.5 text-sm last:border-0">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium text-foreground">{value || '—'}</span>
  </div>
);

export function VehicleDetailsModal({ vehicle, canEdit, canDelete, onClose }: Readonly<VehicleDetailsModalProps>) {
  const tl = useTl();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<VehicleDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [docType, setDocType] = useState<VehicleDocumentType>('license');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VehicleDocument | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const nextRentalDueDate = vehicle.rental_start_date
    ? getNextMonthlyRentalDueDate(vehicle.rental_start_date)
    : null;

  const loadDocuments = async (isCancelled?: () => boolean) => {
    setLoading(true);
    try {
      const docs = await vehicleService.getDocuments(vehicle.id);
      if (isCancelled?.()) return;
      setDocuments(docs);
    } catch (err) {
      if (isCancelled?.()) return;
      logError('[VehicleDetailsModal] load documents failed', err);
      toast({ title: tl('تعذّر تحميل المستندات'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadDocuments(() => cancelled).catch(() => {
      // loadDocuments already reports the failure and sets the retry state.
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const handleUpload = async () => {
    if (!file) {
      toast({ title: tl('اختر ملفاً أولاً'), variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `${vehicle.id}/${docType}-${Date.now()}.${ext}`;
      await storageService.uploadFile('vehicle-documents', path, file);
      await vehicleService.addDocument({
        vehicle_id: vehicle.id,
        doc_type: docType,
        file_path: path,
        file_name: file.name,
      });
      toast({ title: tl('تم رفع المستند') });
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      await loadDocuments();
    } catch (err) {
      logError('[VehicleDetailsModal] upload failed', err);
      toast({ title: tl('فشل رفع المستند'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const handleView = async (doc: VehicleDocument) => {
    setBusyDocId(doc.id);
    try {
      const url = await storageService.createSignedUrl('vehicle-documents', doc.file_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({ title: tl('تعذّر فتح المستند'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDownload = async (doc: VehicleDocument) => {
    setBusyDocId(doc.id);
    try {
      const url = await storageService.createSignedDownloadUrl('vehicle-documents', doc.file_path);
      const link = document.createElement('a');
      link.href = url;
      link.download = doc.file_name;
      link.click();
    } catch (err) {
      toast({ title: tl('تعذّر تنزيل المستند'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setBusyDocId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await vehicleService.deleteDocument(deleteTarget.id);
      toast({ title: tl('تم حذف المستند') });
      setDeleteTarget(null);
      await loadDocuments();
    } catch (err) {
      toast({ title: tl('فشل حذف المستند'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  const renderDocsContent = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin" />{' '}{tl('جاري التحميل…')}
        </div>
      );
    }
    if (documents.length === 0) {
      return (
        <TableStatusPanel status="empty" title={tl('لا توجد مستندات مرفوعة لهذه المركبة')} description={tl('ارفع الاستمارة والتأمين والتفويض من نموذج تعديل المركبة.')} className="min-h-32 py-6" />
      );
    }
    return (
      <ul className="divide-y divide-border/40">
        {documents.map((doc) => (
          <li key={doc.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{doc.file_name}</p>
              <p className="text-xs text-muted-foreground">
                {DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type} • {format(parseISO(doc.created_at), 'yyyy-MM-dd')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11" title={tl('عرض')} aria-label={tl('عرض')} disabled={busyDocId === doc.id} onClick={() => handleView(doc)}>
                <Eye size={15} />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11" title={tl('تنزيل')} aria-label={tl('تنزيل')} disabled={busyDocId === doc.id} onClick={() => handleDownload(doc)}>
                <Download size={15} />
              </Button>
              {canDelete && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-muted-foreground hover:text-destructive"
                  title={tl('حذف')}
                  aria-label={tl('حذف')}
                  onClick={() => setDeleteTarget(doc)}
                >
                  <Trash2 size={15} className="text-destructive" />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText size={18} />{' '}{tl('بيانات ومستندات المركبة — {{plate_number}}', { plate_number: vehicle.plate_number })}
            </DialogTitle>
          </DialogHeader>

          {/* Vehicle summary */}
          <div className="rounded-xl border border-border/50 bg-muted/20 p-3">
            {infoRow(tl('رقم اللوحة (عربي)'), vehicle.plate_number)}
            {infoRow(tl('رقم اللوحة (إنجليزي)'), vehicle.plate_number_en ?? '')}
            {infoRow(tl('النوع'), typeLabels[vehicle.type])}
            {infoRow(tl('الماركة / الموديل'), [vehicle.brand, vehicle.model].filter(Boolean).join(' / '))}
            {infoRow(tl('سنة الصنع'), vehicle.year ? String(vehicle.year) : '')}
            {infoRow(tl('الحالة'), statusLabels[vehicle.status])}
            {vehicle.status === 'rental' && infoRow(
              tl('تاريخ بدء الإيجار'),
              vehicle.rental_start_date ? format(parseISO(vehicle.rental_start_date), 'yyyy-MM-dd') : '',
            )}
            {vehicle.status === 'rental' && infoRow(
              tl('قيمة الإيجار الشهري'),
              vehicle.rental_monthly_amount == null ? '' : formatCurrency(vehicle.rental_monthly_amount),
            )}
            {vehicle.status === 'rental' && infoRow(
              tl('الاستحقاق القادم'),
              nextRentalDueDate ? format(nextRentalDueDate, 'yyyy-MM-dd') : '',
            )}
            {infoRow(tl('المندوب الحالي'), vehicle.current_rider ?? '')}
            {infoRow(tl('انتهاء التأمين'), vehicle.insurance_expiry ? format(parseISO(vehicle.insurance_expiry), 'yyyy-MM-dd') : '')}
            {infoRow(tl('انتهاء التسجيل'), vehicle.registration_expiry ? format(parseISO(vehicle.registration_expiry), 'yyyy-MM-dd') : '')}
            {infoRow(tl('انتهاء التفويض'), vehicle.authorization_expiry ? format(parseISO(vehicle.authorization_expiry), 'yyyy-MM-dd') : '')}
            {infoRow(tl('ملاحظات'), vehicle.notes ?? '')}
          </div>

          {/* Upload new document */}
          {canEdit && (
            <div className="rounded-xl border border-border/50 p-3 space-y-2">
              <p className="text-sm font-semibold">{tl('رفع مستند جديد')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2">
                <Select value={docType} onValueChange={(v) => setDocType(v as VehicleDocumentType)}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOC_TYPE_OPTIONS.map((t) => (
                      <SelectItem key={t} value={t}>{DOC_TYPE_LABELS[t]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="h-9 text-xs"
                  inputClassName="file:h-full file:bg-transparent file:text-foreground file:text-xs file:font-medium file:border-0"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </div>
              <div className="flex justify-end">
                <Button size="sm" className="gap-1.5" onClick={handleUpload} disabled={uploading || !file}>
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploading ? tl('جاري الرفع…') : tl('رفع المستند')}
                </Button>
              </div>
            </div>
          )}

          {/* Documents list */}
          <div className="rounded-xl border border-border/50">
            <div className="border-b border-border/50 px-3 py-2 text-sm font-semibold">{tl('المستندات ({{documentsCount}})', { documentsCount: documents.length })}</div>
            {renderDocsContent()}
          </div>

          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={onClose}>{tl('إغلاق')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('تأكيد حذف المستند')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tl('هل أنت متأكد من حذف المستند')}{' '}<span className="font-semibold text-foreground">{deleteTarget?.file_name}</span>{tl('؟ لا يمكن التراجع عن هذا الإجراء.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? tl('جاري الحذف…') : tl('حذف')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
