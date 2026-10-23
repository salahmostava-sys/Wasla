import { formatCurrency, uiLocale } from '@shared/lib/formatters';
import { useTranslation } from 'react-i18next';

import { useState, useMemo } from 'react';
import { Plus, Trash2, Search, Wrench, Calendar, Car, Banknote, Pencil, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { DateRangeField } from '@shared/components/DateRangeField';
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
import { useMaintenanceLogs, useSpareParts, useInvalidateMaintenanceQueries } from '@modules/maintenance/hooks/useMaintenanceData';
import { vehicleService } from '@services/vehicleService';
import * as maintenanceService from '@services/maintenanceService';
import type { MaintenanceLogWithDetails } from '@services/maintenanceService';
import { AddMaintenanceModal } from '@modules/maintenance/components/AddMaintenanceModal';
import { useQuery } from '@tanstack/react-query';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { useTl } from '@app/i18n/literals';

const TYPE_COLORS: Record<string, string> = {
  'غيار زيت':    'bg-warning/10 text-foreground',
  'صيانة دورية': 'bg-info/10 text-info',
  'إطارات':      'bg-muted text-foreground',
  'بطارية':      'bg-primary/10 text-primary',
  'فرامل':       'bg-warning/10 text-foreground',
  'أعطال':       'bg-destructive/10 text-destructive',
  'أخرى':        'bg-muted text-muted-foreground',
};

function LogCard({ log, canEdit, canDelete, onEdit, onDelete }: Readonly<{
  log: MaintenanceLogWithDetails;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (log: MaintenanceLogWithDetails) => void;
  onDelete: (log: MaintenanceLogWithDetails) => void;
}>) {
  const tl = useTl();
  const { i18n } = useTranslation();
  const colorClass = TYPE_COLORS[log.type] ?? TYPE_COLORS['أخرى'];
  const dateFormatted = log.maintenance_date
    ? new Date(log.maintenance_date).toLocaleDateString(uiLocale(i18n.language), { year: 'numeric', month: 'long', day: 'numeric' })
    : '—';
  const currency = tl('ر.س');
  const vehicleTypeLabel = log.vehicles?.type === 'car' ? tl('سيارة') : tl('دباب');

  return (
    <div className="bg-card border border-border/60 rounded-xl p-4 hover:shadow-md transition-shadow group">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${colorClass}`}>
            {tl(log.type)}
          </span>
          {log.status && log.status !== 'مكتملة' && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-warning/10 text-foreground ">
              {tl(log.status)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {canEdit && (
            <Button variant="ghost" type="button"
              onClick={() => onEdit(log)}
              className="text-muted-foreground hover:text-primary p-1 rounded"
              title={tl('تعديل')}
            >
              <Pencil size={15} />
            </Button>
          )}
          {canDelete && (
            <Button variant="ghost" type="button"
              onClick={() => onDelete(log)}
              className="text-muted-foreground hover:text-destructive p-1 rounded"
              title={tl('حذف')}
            >
              <Trash2 size={15} className="text-destructive" />
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-4 text-sm">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Car size={13} className="shrink-0" />
          <span className="font-semibold text-foreground">{log.vehicles?.plate_number ?? '—'}</span>
          {log.vehicles?.type && <span className="text-xs text-muted-foreground">({vehicleTypeLabel})</span>}
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Calendar size={13} className="shrink-0" />
          <span className="text-foreground">{dateFormatted}</span>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground col-span-2">
          <Banknote size={13} className="shrink-0" />
          <span className="font-bold text-foreground">{formatCurrency(Number(log.total_cost), currency)}</span>
        </div>
      </div>

      {log.notes && (
        <p className="mt-2.5 text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2 leading-relaxed">
          {log.notes}
        </p>
      )}

      {log.maintenance_parts && log.maintenance_parts.length > 0 && (
        <div className="mt-3 space-y-1">
          <p className="text-xs font-semibold text-muted-foreground mb-1.5">{tl('قطع الغيار المستخدمة:')}</p>
          {log.maintenance_parts.map(p => (
            <div key={p.id} className="flex items-center justify-between text-xs bg-muted/30 rounded px-2.5 py-1.5">
              <span>{p.spare_parts?.name_ar ?? '—'}</span>
              <span className="text-muted-foreground">
                {p.quantity_used} {p.spare_parts?.unit ? tl(p.spare_parts.unit) : ''} × {formatCurrency(Number(p.cost_at_time), currency)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function MaintenanceLogsTab() {
  const tl = useTl();
  const { permissions } = usePermissions('maintenance');
  const { toast } = useToast();
  const invalidate = useInvalidateMaintenanceQueries();
  const logsQ = useMaintenanceLogs();
  const partsQ = useSpareParts();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);

  const vehiclesQ = useQuery({
    queryKey: ['vehicles', 'select', uid],
    queryFn: () => vehicleService.getForSelect(),
    enabled,
    staleTime: 5 * 60_000,
  });

  const [search, setSearch] = usePersistentState('list:maintenance-logs:search:v1', '', isStringValue);
  const [dateFrom, setDateFrom] = usePersistentState('list:maintenance-logs:date-from:v1', '', isStringValue);
  const [dateTo, setDateTo] = usePersistentState('list:maintenance-logs:date-to:v1', '', isStringValue);
  const [addOpen, setAddOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<MaintenanceLogWithDetails | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceLogWithDetails | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleEdit = (log: MaintenanceLogWithDetails) => {
    setEditingLog(log);
    setAddOpen(true);
  };

  const logs = useMemo(() => logsQ.data ?? [], [logsQ.data]);

  const filtered = useMemo(() => {
    let result = logs;
    const t = search.trim().toLowerCase();
    if (t) {
      result = result.filter(l =>
        [l.vehicles?.plate_number, l.type, l.notes ?? ''].join(' ').toLowerCase().includes(t)
      );
    }
    if (dateFrom) {
      result = result.filter(l => l.maintenance_date >= dateFrom);
    }
    if (dateTo) {
      result = result.filter(l => l.maintenance_date <= dateTo);
    }
    return result;
  }, [logs, search, dateFrom, dateTo]);
  const hasActiveFilters = Boolean(search.trim() || dateFrom || dateTo);
  const resetFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
  };

  const totalCost = useMemo(() =>
    logs.reduce((s, l) => s + Number(l.total_cost ?? 0), 0), [logs]
  );

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await maintenanceService.deleteMaintenanceLog(deleteTarget.id);
      toast({ title: tl('تم حذف سجل الصيانة') });
      invalidate();
    } catch (err) {
      toast({ title: tl('خطأ في الحذف'), description: (err as Error).message, variant: 'destructive' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  if (logsQ.isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-40 rounded-xl" />)}
      </div>
    );
  }

  if (logsQ.isError || partsQ.isError) {
    return (
      <div className="space-y-4">
        {logsQ.isError && (
          <QueryErrorRetry
            error={logsQ.error}
            isFetching={logsQ.isFetching}
            onRetry={() => logsQ.refetch().catch(() => {})}
            title={tl('تعذر تحميل سجلات الصيانة')}
            hint={tl('تحقق من الاتصال بالإنترنت أو أعد المحاولة.')}
          />
        )}
        {partsQ.isError && (
          <QueryErrorRetry
            error={partsQ.error}
            isFetching={partsQ.isFetching}
            onRetry={() => partsQ.refetch().catch(() => {})}
            title={tl('تعذر تحميل قطع الغيار')}
            hint={tl('تحقق من الاتصال بالإنترنت أو أعد المحاولة.')}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 items-start">
        <div className="flex gap-4">
          <div className="text-center">
            <p className="text-2xl font-bold font-mono tabular-nums text-foreground">{logs.length}</p>
            <p className="text-xs text-muted-foreground">{tl('إجمالي السجلات')}</p>
          </div>
          <div className="border-s border-border/50" />
          <div className="text-center">
            <p className="text-2xl font-bold font-mono tabular-nums text-primary">{totalCost.toLocaleString('en-US')}</p>
            <p className="text-xs text-muted-foreground">{tl('إجمالي التكاليف (ر.س)')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
          <div className="relative flex-1 min-w-[min(100%,16rem)]">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={tl('بحث باللوحة أو نوع الصيانة...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="ps-8"
            />
          </div>
          <DateRangeField
            from={dateFrom}
            to={dateTo}
            onChange={({ from, to }) => { setDateFrom(from); setDateTo(to); }}
            className="w-full sm:w-56 sm:shrink-0"
          />
          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="sm" className="gap-1.5 shrink-0" onClick={resetFilters}>
              <X size={14} />{' '}{tl('مسح')}
            </Button>
          )}
          <span className="text-xs font-medium text-foreground whitespace-nowrap">
            {tl('{{value}} من {{value2}}', { value: filtered.length.toLocaleString('en-US'), value2: logs.length.toLocaleString('en-US') })}
          </span>
          {permissions.can_edit && (
            <Button onClick={() => setAddOpen(true)} className="gap-1.5 shrink-0">
              <Plus size={16} />{' '}{tl('إضافة صيانة')}
            </Button>
          )}
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Wrench size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-semibold">{hasActiveFilters ? tl('لا توجد نتائج مطابقة') : tl('لا توجد سجلات صيانة')}</p>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={resetFilters}>
              {tl('مسح الفلاتر')}
            </Button>
          )}
          {!hasActiveFilters && permissions.can_edit && (
            <p className="text-sm mt-1">{tl('اضغط "إضافة صيانة" لتسجيل أول عملية')}</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(log => (
            <LogCard
              key={log.id}
              log={log}
              canEdit={permissions.can_edit}
              canDelete={permissions.can_delete}
              onEdit={handleEdit}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <AddMaintenanceModal
        open={addOpen}
        onOpenChange={(v) => {
          setAddOpen(v);
          if (!v) setEditingLog(null);
        }}
        vehicles={vehiclesQ.data ?? []}
        spareParts={partsQ.data ?? []}
        editLog={editingLog}
      />

      {/* Delete Confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={v => !v && setDeleteTarget(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('حذف سجل الصيانة')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tl('هل أنت متأكد من حذف صيانة "')}{deleteTarget?.type}{tl('" للمركبة "')}{deleteTarget?.vehicles?.plate_number}{tl('"؟ لا يمكن التراجع عن هذا الإجراء.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? tl('جاري الحذف...') : tl('نعم، احذف')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
