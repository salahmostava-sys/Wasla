import { differenceInDays, parseISO } from 'date-fns';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Hash,
  Layers,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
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
import { TableActions, type TableActionsProps } from '@shared/components/table/TableActions';
import {
  TableToolbar,
  TableToolbarGroup,
  TableToolbarPrimary,
  TableToolbarSummary,
} from '@shared/components/table/TableToolbar';
import { countUnassignedOrUnusedTierNumbers } from '@modules/employees/lib/tierInventory';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  type TierRow,
} from '@modules/employees/types/tier.types';

export interface AbscondedTierAlert {
  name: string;
  simNumber: string;
  vehiclePlate: string;
  tierIds: string[];
  employeeId: string;
}

export function TierEmptyState({
  hasActiveFilters,
  onResetFilters,
}: Readonly<{ hasActiveFilters: boolean; onResetFilters: () => void }>) {
  if (hasActiveFilters) {
    return (
      <TableStatusPanel
        status="empty"
        title="لا توجد نتائج مطابقة"
        description="غيّر كلمات البحث أو امسح الفلاتر لعرض كل الشرائح."
        actionLabel="مسح الفلاتر"
        onAction={onResetFilters}
        className="min-h-[min(48vh,26rem)]"
      />
    );
  }

  return (
    <TableStatusPanel
      status="empty"
      title="لا توجد شرائح مسجلة"
      description="أضف شريحة جديدة لبدء إدارة التوزيع والمنصات."
      className="min-h-[min(48vh,26rem)]"
    />
  );
}

export function TierLoadingState() {
  return <TableStatusPanel status="loading" title="جارٍ تحميل بيانات الشرائح" className="flex-1" />;
}

export function TierPageHeader({
  addingRow,
  canEdit,
  onAdd,
}: Readonly<{ addingRow: boolean; canEdit: boolean; onAdd: () => void }>) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <nav className="page-breadcrumb" aria-label="مسار الصفحة">
          <span>العمليات</span>
          <span className="page-breadcrumb-sep" aria-hidden>/</span>
          <span>شرائح الشركة</span>
        </nav>
        <h1 className="page-title flex items-center gap-2"><Layers size={20} aria-hidden /> شرائح الشركة</h1>
      </div>
      <Button className="gap-2" onClick={onAdd} disabled={addingRow || !canEdit}>
        <Plus size={15} aria-hidden /> إضافة شريحة
      </Button>
    </header>
  );
}

export function TierStats({ tiers, referenceDate = new Date() }: Readonly<{ tiers: TierRow[]; referenceDate?: Date }>) {
  const stats = [
    { label: 'إجمالي الشرائح', value: tiers.length, icon: Layers, iconClass: 'text-primary', surface: 'bg-primary/10', valueClass: 'text-foreground' },
    { label: 'مسلّمة', value: tiers.filter((tier) => tier.delivery_status === STATUS_DELIVERED).length, icon: CheckCircle2, iconClass: 'text-success', surface: 'bg-success/10', valueClass: 'text-success' },
    { label: 'غير مسلّمة', value: tiers.filter((tier) => tier.delivery_status === STATUS_NOT_DELIVERED).length, icon: AlertTriangle, iconClass: 'text-muted-foreground', surface: 'bg-muted', valueClass: 'text-muted-foreground' },
    { label: 'بدون مندوب أو غير مستخدمة', value: countUnassignedOrUnusedTierNumbers(tiers), icon: AlertTriangle, iconClass: 'text-warning', surface: 'bg-warning/10', valueClass: 'text-warning' },
    {
      label: 'تجديد قريب (≤30 يوم)',
      value: tiers.filter((tier) => {
        const days = differenceInDays(parseISO(tier.renewal_date), referenceDate);
        return days >= 0 && days <= 30;
      }).length,
      icon: Calendar,
      iconClass: 'text-warning',
      surface: 'bg-warning/10',
      valueClass: 'text-warning',
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" aria-label="ملخص شرائح الشركة">
      {stats.map(({ label, value, icon: Icon, iconClass, surface, valueClass }) => (
        <div key={label} className="flex items-center justify-between rounded-2xl border border-border/50 bg-card p-4">
          <div>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={`mt-0.5 font-mono text-2xl font-bold ${valueClass}`}>{value}</dd>
          </div>
          <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${surface}`} aria-hidden>
            <Icon size={17} className={iconClass} />
          </div>
        </div>
      ))}
    </dl>
  );
}

interface TierToolbarProps extends Pick<
  TableActionsProps,
  'onDownloadTemplate' | 'onImportFile' | 'onExport' | 'onPrint'
> {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  selectedCount: number;
  onBulkDelete: () => void;
  bulkDeleting: boolean;
  canDelete: boolean;
  canEdit: boolean;
  fileActionsLoading: boolean;
  loading: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  visibleCount: number;
  totalCount: number;
}

export function TierToolbar(props: Readonly<TierToolbarProps>) {
  const statusOptions = [
    { value: 'all', label: 'الكل' },
    { value: STATUS_DELIVERED, label: 'مسلّمة' },
    { value: STATUS_NOT_DELIVERED, label: 'غير مسلّمة' },
  ];

  return (
    <TableToolbar ariaLabel="أدوات جدول شرائح الموظفين">
      <TableToolbarPrimary className="relative sm:max-w-md">
        <Search size={14} className="pointer-events-none absolute inset-inline-start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="البحث في شرائح الموظفين"
          placeholder="بحث بالاسم أو رقم الشريحة..."
          className="h-9 w-full ps-8 pe-3"
          value={props.search}
          onChange={(event) => props.onSearchChange(event.target.value)}
        />
      </TableToolbarPrimary>
      <TableToolbarGroup className="gap-1">
        {props.selectedCount > 0 && (
          <Button
            variant="destructive"
            size="sm"
            onClick={props.onBulkDelete}
            disabled={props.bulkDeleting || !props.canDelete}
            className="h-9 gap-1 px-3"
          >
            {props.bulkDeleting
              ? <Loader2 size={14} className="animate-spin" aria-hidden />
              : <Trash2 size={14} aria-hidden />}
            مسح ({props.selectedCount})
          </Button>
        )}
        {statusOptions.map((status) => (
          <Button
            variant="ghost"
            type="button"
            key={status.value}
            onClick={() => props.onStatusFilterChange(status.value)}
            aria-pressed={props.statusFilter === status.value}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              props.statusFilter === status.value
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-accent'
            }`}
          >
            {status.label}
          </Button>
        ))}
      </TableToolbarGroup>
      <TableActions
        onDownloadTemplate={props.onDownloadTemplate}
        onImportFile={props.onImportFile}
        onExport={props.onExport}
        onPrint={props.onPrint}
        loading={props.fileActionsLoading}
        disabled={props.loading}
        hideImport={!props.canEdit}
        className="shrink-0"
      />
      {props.hasActiveFilters && (
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={props.onResetFilters}>
          <X size={14} aria-hidden /> مسح الفلاتر
        </Button>
      )}
      <TableToolbarSummary>
        {props.visibleCount.toLocaleString('en-US')} من {props.totalCount.toLocaleString('en-US')} سجل
      </TableToolbarSummary>
    </TableToolbar>
  );
}

export function AbscondedTierAlertDialog({
  alert,
  canEdit,
  updating,
  onCancel,
  onConfirm,
}: Readonly<{
  alert: AbscondedTierAlert | null;
  canEdit: boolean;
  updating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  return (
    <AlertDialog open={Boolean(alert)} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle size={18} aria-hidden /> تنبيه — مندوب هروب
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-1.5 text-sm leading-relaxed">
            <p>المندوب <strong>{alert?.name}</strong> تم تسجيله كـ <strong>هروب</strong>.</p>
            <div className="mt-2 space-y-1 rounded-lg bg-muted p-3 text-foreground">
              <p className="flex items-center gap-1.5"><Hash size={13} aria-hidden /> رقم الشريحة: <span className="font-mono font-semibold">{alert?.simNumber}</span></p>
              <p className="flex items-center gap-1.5"><Car size={13} aria-hidden /> رقم المركبة الأخيرة: <span className="font-semibold">{alert?.vehiclePlate}</span></p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">هل تريد تغيير حالة الشرائح المرتبطة إلى <strong>غير مسلّمة</strong>؟</p>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>لاحقاً</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={!canEdit || updating}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
          >
            {updating && <Loader2 size={14} className="ml-1 animate-spin" aria-hidden />}
            تأكيد التغيير
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
