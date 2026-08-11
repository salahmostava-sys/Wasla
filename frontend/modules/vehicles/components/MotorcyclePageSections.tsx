import { CircleCheck, Plus, Search, TriangleAlert, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import {
  TableToolbar,
  TableToolbarGroup,
  TableToolbarPrimary,
  TableToolbarSummary,
} from '@shared/components/table/TableToolbar';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { ALL_STATUSES, statusLabels } from '@modules/vehicles/types';
import type { MotorcycleFileHint } from '@modules/vehicles/hooks/useMotorcycleFileActions';

interface MotorcyclePageHeaderProps {
  canEdit: boolean;
  onExport: () => void;
  onDownloadTemplate: () => void;
  onImportFile: (file: File) => void;
  onPrint: () => void;
  onAdd: () => void;
  onWarmForm: () => void;
}

export function MotorcyclePageHeader({
  canEdit,
  onExport,
  onDownloadTemplate,
  onImportFile,
  onPrint,
  onAdd,
  onWarmForm,
}: Readonly<MotorcyclePageHeaderProps>) {
  const actions = (
    <>
      <FileActionsMenu
        onExport={onExport}
        onDownloadTemplate={onDownloadTemplate}
        onImportFile={canEdit ? onImportFile : undefined}
        onPrint={onPrint}
        hideImport={!canEdit}
      />
      {canEdit && (
        <Button className="gap-2" onClick={onAdd} onMouseEnter={onWarmForm} onFocus={onWarmForm}>
          <Plus size={16} aria-hidden="true" /> إضافة مركبة
        </Button>
      )}
    </>
  );
  return (
    <PageHeader
      title="بيانات الدبابات"
      breadcrumbs={['العمليات', 'بيانات الدبابات']}
      breadcrumbLabel="مسار صفحة المركبات"
      description="إدارة المخزون والحالة التشغيلية والوثائق المرتبطة بكل مركبة."
      actions={actions}
    />
  );
}

interface MotorcycleFiltersToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  type: string;
  onTypeChange: (value: string) => void;
  hasActiveFilters: boolean;
  onReset: () => void;
  visibleCount: number;
  totalCount: number;
}

export function MotorcycleFiltersToolbar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  type,
  onTypeChange,
  hasActiveFilters,
  onReset,
  visibleCount,
  totalCount,
}: Readonly<MotorcycleFiltersToolbarProps>) {
  return (
    <TableToolbar ariaLabel="أدوات جدول المركبات">
      <TableToolbarPrimary className="relative w-full sm:w-72 md:w-80">
        <Search size={15} className="pointer-events-none absolute inset-inline-start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input aria-label="البحث في المركبات" placeholder="بحث برقم اللوحة، الماركة…" className="h-9 w-full ps-9" value={search} onChange={(event) => onSearchChange(event.target.value)} />
      </TableToolbarPrimary>
      <TableToolbarGroup>
        <Select value={status} onValueChange={onStatusChange}>
          <SelectTrigger aria-label="تصفية حسب حالة المركبة" className="h-9 w-full sm:w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">جميع الحالات</SelectItem>
            {ALL_STATUSES.map((value) => <SelectItem key={value} value={value}>{statusLabels[value]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={onTypeChange}>
          <SelectTrigger aria-label="تصفية حسب نوع المركبة" className="h-9 w-full sm:w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأنواع</SelectItem>
            <SelectItem value="motorcycle">دباب</SelectItem>
            <SelectItem value="car">سيارة</SelectItem>
          </SelectContent>
        </Select>
        {hasActiveFilters && (
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1.5 whitespace-nowrap" onClick={onReset}>
            <X size={14} aria-hidden="true" /> مسح الفلاتر
          </Button>
        )}
      </TableToolbarGroup>
      <TableToolbarSummary>
        <span className="font-mono tabular-nums">{visibleCount.toLocaleString('en-US')}</span>
        {' من '}
        <span className="font-mono tabular-nums">{totalCount.toLocaleString('en-US')}</span>
        {' مركبة'}
      </TableToolbarSummary>
    </TableToolbar>
  );
}

export function MotorcycleFileFeedback({ hint }: Readonly<{ hint: MotorcycleFileHint | null }>) {
  if (!hint) return null;
  const Icon = hint.kind === 'err' ? TriangleAlert : CircleCheck;
  return (
    <output
      className={`flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm ${
        hint.kind === 'err'
          ? 'border-destructive/40 bg-destructive/10 text-destructive'
          : 'border-success/40 bg-success/10 text-success'
      }`}
      role={hint.kind === 'err' ? 'alert' : 'status'}
    >
      <Icon size={14} aria-hidden="true" />
      {hint.message}
    </output>
  );
}

export function VehicleQueryLimitNotice({ count, limit }: Readonly<{ count: number; limit: number }>) {
  if (count < limit) return null;
  return (
    <p className="rounded-lg border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning-foreground" role="status">
      يُحمّل حتى <span className="font-mono tabular-nums">{limit.toLocaleString('en-US')}</span> مركبة في الصفحة. إذا كان لديك أكثر، قسّم الاستيراد أو راجع التقارير.
    </p>
  );
}
