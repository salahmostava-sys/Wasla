import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import type { OrderImportBatch } from '@services/performanceService';
import { tl, useTl } from '@app/i18n/literals';

function sourceLabel(sourceType: OrderImportBatch['source_type']) {
  switch (sourceType) {
    case 'excel':
      return 'Excel';
    case 'api':
      return 'API';
    default:
      return 'Manual';
  }
}

function statusLabel(status: OrderImportBatch['status']) {
  switch (status) {
    case 'completed':
      return tl('مكتمل');
    case 'failed':
      return tl('فشل');
    default:
      return tl('قيد التنفيذ');
  }
}

interface OrdersImportHistorySummaryProps {
  batches: OrderImportBatch[];
  onDelete?: (batchId: string) => void | Promise<void>;
  canDelete?: boolean;
}

export function OrdersImportHistorySummary(props: Readonly<OrdersImportHistorySummaryProps>) {
  const tl = useTl();
  const { batches, onDelete, canDelete = true } = props;
  const [isSectionOpen, setIsSectionOpen] = useState(false);
  const [expandedBatch, setExpandedBatch] = useState<string | null>(null);
  const [deleteBatch, setDeleteBatch] = useState<OrderImportBatch | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { t } = useTranslation();

  const confirmDeleteBatch = async () => {
    if (!deleteBatch || !onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(deleteBatch.id);
    } finally {
      setDeleting(false);
      setDeleteBatch(null);
    }
  };

  if (batches.length === 0) {
    return null;
  }

  const toggleExpand = (batchId: string) => {
    setExpandedBatch(expandedBatch === batchId ? null : batchId);
  };

  return (
    <div className="bg-card border border-border/80 p-2.5 shadow-2xs rounded-xl">
      <div
        className="flex items-center justify-between gap-3 cursor-pointer select-none"
        onClick={() => setIsSectionOpen((prev) => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsSectionOpen((prev) => !prev);
          }
        }}
        aria-expanded={isSectionOpen}
      >
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-muted-foreground shrink-0" tabIndex={-1} aria-hidden>
            {isSectionOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
          <span className="text-xs font-bold text-foreground">{tl('سجل عمليات الاستيراد الأخيرة')}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-semibold tabular-nums">
            {batches.length} {batches.length === 1 ? tl('دفعة') : tl('دفعات')}
          </span>
        </div>
        <span className="text-xs text-primary font-medium hover:underline">
          {isSectionOpen ? tl('طي السجل') : tl('عرض السجل')}
        </span>
      </div>

      {isSectionOpen && (
        <div className="space-y-2 mt-2.5 pt-2.5 border-t border-border/60">
        {batches.map((batch) => {
          const isExpanded = expandedBatch === batch.id;
          const hasErrors = batch.error_count > 0 || (batch.error_summary && batch.error_summary.length > 0);

          return (
            <div
              key={batch.id}
              className="rounded-lg border border-border/50 overflow-hidden"
            >
              <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-card rounded-2xl">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-foreground">{batch.file_name || tl('بدون اسم ملف')}</span>
                    <span className="text-xs text-muted-foreground">{sourceLabel(batch.source_type)}</span>
                    {hasErrors && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-medium  ">
                        {tl('{{error_count}} أخطاء', { error_count: batch.error_count })}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {tl('{{value}} / {{value2}} صف', { value: batch.imported_rows.toLocaleString('en-US'), value2: batch.total_rows.toLocaleString('en-US') })}
                    {batch.skipped_rows > 0 ? tl(' • {{skipped_rows}} تخطي', { skipped_rows: batch.skipped_rows }) : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={(() => {
                      if (batch.status === 'completed') return 'text-xs font-bold text-success';
                      if (batch.status === 'failed') return 'text-xs font-bold text-destructive';
                      return 'text-xs font-bold text-warning';
                    })()}
                  >
                    {statusLabel(batch.status)}
                  </span>

                  {hasErrors && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0"
                      onClick={() => toggleExpand(batch.id)}
                      title={isExpanded ? tl('إخفاء التفاصيل') : tl('عرض التفاصيل')}
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </Button>
                  )}

                  {canDelete && onDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10  "
                      onClick={() => setDeleteBatch(batch)}
                      disabled={deleting}
                      title={tl('حذف السجل')}
                    >
                      <Trash2 size={16} className="text-destructive" />
                    </Button>
                  )}
                </div>
              </div>

              {isExpanded && hasErrors && batch.error_summary && (
                <div className="px-3 py-2 bg-destructive/5 border-t border-destructive/20  ">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertCircle size={14} className="text-destructive" />
                    <span className="text-xs font-semibold text-destructive ">{tl('تفاصيل الأخطاء:')}</span>
                  </div>
                  <ul className="space-y-1">
                    {batch.error_summary.map((err) => (
                      <li key={`${err.row}-${err.reason}-${err.details ?? ''}`} className="text-xs text-destructive ">
                        {err.row ? tl('الصف {{row}}: ', { row: err.row }) : ''}{err.reason}
                        {err.details ? ` (${err.details})` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              </div>
            );
          })}
        </div>
      )}
      <DestructiveConfirmDialog
        open={deleteBatch !== null}
        title={t('confirmImportBatchDeleteTitle')}
        description={t('confirmImportBatchDeleteDescription', { name: deleteBatch?.file_name || t('importBatchUnnamedFile') })}
        confirmLabel={t('confirmDeleteAction')}
        pending={deleting}
        onOpenChange={(open) => { if (!open && !deleting) setDeleteBatch(null); }}
        onConfirm={() => void confirmDeleteBatch()}
      />
    </div>
  );
}
