import { useDeferredValue, useMemo, useState } from 'react';
import { Ban, FolderOpen, RotateCcw, Search, Stamp, Trash2, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@app/providers/AuthContext';
import { letterService, type LetterListFilters, type LetterRow } from '@services/letterService';
import { Badge } from '@shared/components/ui/badge';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { Button } from '@shared/components/ui/button';
import { DateField } from '@shared/components/ui/date-field';
import { Input } from '@shared/components/ui/input';
import { SimplePagination } from '@shared/components/ui/pagination';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useToast } from '@shared/hooks/use-toast';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@shared/lib/query';
import { useLettersList } from '../hooks/useLettersList';
import { formatIsoDateNumeric } from '../lib/letterDates';
import { letterErrorKey } from '../lib/letterErrors';
import { lettersQueryKeys } from '../lib/queryKeys';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import { LETTER_TEMPLATE_KEYS, type LetterStatus, type LetterTemplateKey } from '../types/letter.types';
import { LetterRestoreConfirmDialog } from './LetterRestoreConfirmDialog';
import { LetterStampRejectDialog } from './LetterStampDialogs';

const PAGE_SIZE = 20;
const ALL = 'all';

function employeeName(row: LetterRow): string {
  if (row.template_key === 'payment_voucher' && typeof row.fields.payee === 'string') {
    return row.fields.payee.trim() || '—';
  }
  const employee = row.fields.employee;
  if (employee && typeof employee === 'object' && 'name' in employee && typeof employee.name === 'string') {
    return employee.name.trim() || '—';
  }
  return '—';
}

function StatusBadge({ row }: Readonly<{ row: LetterRow }>) {
  const { t } = useTranslation();
  if (row.status === 'cancelled') return <Badge variant="destructive">{t('letterStatusCancelled')}</Badge>;
  if (row.printed_at) return <Badge variant="secondary">{t('letterStatusPrinted')}</Badge>;
  return <Badge variant="outline">{t('letterStatusDraft')}</Badge>;
}

function StampBadge({ row }: Readonly<{ row: LetterRow }>) {
  const { t } = useTranslation();
  const status = row.stamp_status ?? 'none';
  if (status === 'approved') return <Badge variant="secondary">{t('letterStampStatusApproved')}</Badge>;
  if (status === 'pending') return <Badge variant="outline">{t('letterStampStatusPending')}</Badge>;
  if (status === 'rejected') return <Badge variant="destructive">{t('letterStampStatusRejected')}</Badge>;
  return <span className="text-xs text-muted-foreground">{t('letterStampStatusNone')}</span>;
}

interface Filters {
  search: string;
  templateKey: LetterTemplateKey | typeof ALL;
  status: LetterStatus | typeof ALL;
  from: string;
  to: string;
}

const EMPTY_FILTERS: Filters = { search: '', templateKey: ALL, status: ALL, from: '', to: '' };

type RowAction = 'cancel' | 'restore' | 'delete';

/** What each confirmable row action runs and says. */
const ROW_ACTIONS: Record<RowAction, {
  run: (id: string) => Promise<void>;
  label: string;
  confirmTitle: string;
  confirmBody: string;
  pending: string;
  done: string;
  failed: string;
}> = {
  cancel: {
    run: (id) => letterService.cancel(id),
    label: 'letterCancel',
    confirmTitle: 'letterCancelConfirmTitle',
    confirmBody: 'letterCancelConfirmBody',
    pending: 'letterCancelPending',
    done: 'letterCancelled',
    failed: 'letterCancelError',
  },
  restore: {
    run: (id) => letterService.restore(id),
    label: 'letterRestore',
    confirmTitle: 'letterRestoreConfirmTitle',
    confirmBody: 'letterRestoreConfirmBody',
    pending: 'letterRestorePending',
    done: 'letterRestored',
    failed: 'letterRestoreError',
  },
  delete: {
    run: (id) => letterService.remove(id),
    label: 'letterDelete',
    confirmTitle: 'letterDeleteConfirmTitle',
    confirmBody: 'letterDeleteConfirmBody',
    pending: 'letterDeletePending',
    done: 'letterDeleted',
    failed: 'letterDeleteError',
  },
};

function FilterBar({
  filters,
  onChange,
  showStatusFilter,
}: Readonly<{ filters: Filters; onChange: (patch: Partial<Filters>) => void; showStatusFilter: boolean }>) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-end gap-3 p-4">
      <div className="relative min-w-[220px] flex-1">
        <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          aria-label={t('lettersSearchLabel')}
          placeholder={t('lettersSearchPlaceholder')}
          className="h-9 ps-8 text-sm"
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
        />
      </div>
      <Select value={filters.templateKey} onValueChange={(value) => onChange({ templateKey: value as Filters['templateKey'] })}>
        <SelectTrigger className="h-9 w-[190px]" aria-label={t('lettersFilterTemplate')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{`${t('lettersFilterTemplate')}: ${t('lettersFilterAll')}`}</SelectItem>
          {LETTER_TEMPLATE_KEYS.map((key) => (
            <SelectItem key={key} value={key}>
              {t(LETTER_TEMPLATES[key].titleKey)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {showStatusFilter ? (
        <Select value={filters.status} onValueChange={(value) => onChange({ status: value as Filters['status'] })}>
          <SelectTrigger className="h-9 w-[150px]" aria-label={t('lettersFilterStatus')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{`${t('lettersFilterStatus')}: ${t('lettersFilterAll')}`}</SelectItem>
            <SelectItem value="active">{t('letterStatusActive')}</SelectItem>
            <SelectItem value="cancelled">{t('letterStatusCancelled')}</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
      <DateField label={t('lettersFrom')} value={filters.from} onChange={(from) => onChange({ from })} maxValue={filters.to || undefined} className="w-[160px]" />
      <DateField label={t('lettersTo')} value={filters.to} onChange={(to) => onChange({ to })} minValue={filters.from || undefined} className="w-[160px]" />
    </div>
  );
}

/** «المحفوظة» / «طلبات الختم»: saved letters list with open, cancel, restore, delete, and stamp approval. */
export function SavedLettersTable({
  canView,
  canEdit,
  canApprove = false,
  mode = 'all',
  onOpen,
  onStatusChanged,
}: Readonly<{
  canView: boolean;
  canEdit: boolean;
  canApprove?: boolean;
  mode?: 'all' | 'pending_stamp';
  onOpen: (letterId: string) => void;
  onStatusChanged?: (letterId: string) => void;
}>) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const uid = authQueryUserId(useAuthQueryGate().userId);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const { permissions } = usePermissions('letters');
  const [searchParams, setSearchParams] = useSearchParams();
  // The last row action asked for, kept after close so the dialog keeps its wording
  // while it fades out.
  const [target, setTarget] = useState<{ row: LetterRow; action: RowAction } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<LetterRow | null>(null);
  const [working, setWorking] = useState(false);
  const search = useDeferredValue(filters.search.trim());
  const pendingOnly = mode === 'pending_stamp';

  const listFilters = useMemo<LetterListFilters>(
    () => ({
      search: search || undefined,
      templateKey: filters.templateKey === ALL ? undefined : filters.templateKey,
      status: pendingOnly ? 'active' : (filters.status === ALL ? undefined : filters.status),
      stampStatus: pendingOnly ? 'pending' : undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [search, filters.templateKey, filters.status, filters.from, filters.to, page, pendingOnly],
  );
  const list = useLettersList(listFilters, canView);

  const updateFilters = (patch: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  const ask = (row: LetterRow, action: RowAction) => {
    setTarget({ row, action });
    setDialogOpen(true);
  };

  /** A deleted letter that is open in the editor must not stay there to be saved again. */
  const closeIfOpen = (id: string) => {
    if (searchParams.get('letter') !== id) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('letter');
        return next;
      },
      { replace: true },
    );
  };

  const confirmAction = async () => {
    if (!target) return;
    const { row, action } = target;
    const config = ROW_ACTIONS[action];
    setWorking(true);
    try {
      await config.run(row.id);
      if (action === 'delete') {
        if (page > 1 && list.data?.rows.length === 1) setPage(page - 1);
        closeIfOpen(row.id);
      } else {
        onStatusChanged?.(row.id);
      }
      await queryClient.invalidateQueries({ queryKey: lettersQueryKeys.all(uid) });
      toast({ title: t(config.done), description: row.letter_number });
      setDialogOpen(false);
    } catch (error) {
      logError(`[letters] ${action} from list`, error);
      const known = letterErrorKey(error);
      toast({ title: t(config.failed), description: known ? t(known) : getErrorMessage(error), variant: 'destructive' });
    } finally {
      setWorking(false);
    }
  };

  const approveRowStamp = async (row: LetterRow) => {
    setWorking(true);
    try {
      await letterService.approveStamp(row.id);
      onStatusChanged?.(row.id);
      await queryClient.invalidateQueries({ queryKey: lettersQueryKeys.all(uid) });
      toast({ title: t('letterStampApproved'), description: row.letter_number });
    } catch (error) {
      logError('[letters] approve stamp from list', error);
      const known = letterErrorKey(error);
      toast({ title: t('letterStampApproveError'), description: known ? t(known) : getErrorMessage(error), variant: 'destructive' });
    } finally {
      setWorking(false);
    }
  };

  const confirmRejectStamp = async (reason: string): Promise<boolean> => {
    if (!rejectTarget) return false;
    setWorking(true);
    try {
      await letterService.rejectStamp(rejectTarget.id, reason);
      onStatusChanged?.(rejectTarget.id);
      await queryClient.invalidateQueries({ queryKey: lettersQueryKeys.all(uid) });
      toast({ title: t('letterStampRejected'), description: rejectTarget.letter_number });
      return true;
    } catch (error) {
      logError('[letters] reject stamp from list', error);
      const known = letterErrorKey(error);
      toast({ title: t('letterStampRejectError'), description: known ? t(known) : getErrorMessage(error), variant: 'destructive' });
      return false;
    } finally {
      setWorking(false);
    }
  };

  const canDecideRow = (row: LetterRow) =>
    canApprove
    && row.status === 'active'
    && row.stamp_status === 'pending'
    && (!row.stamp_requested_to || row.stamp_requested_to === user?.id || isSuperAdmin);

  const columns: TableColumn<LetterRow>[] = [
    { key: 'letter_number', title: t('lettersColNumber'), render: (row) => <span dir="ltr" className="tabular-nums">{row.letter_number}</span> },
    { key: 'letter_date', title: t('lettersColDate'), render: (row) => <span className="tabular-nums">{formatIsoDateNumeric(row.letter_date)}</span> },
    { key: 'template_key', title: t('lettersColTemplate'), render: (row) => t(LETTER_TEMPLATES[row.template_key].titleKey) },
    { key: 'employee', title: t('lettersColEmployee'), render: employeeName },
    { key: 'created_by_name', title: t('lettersColCreatedBy'), render: (row) => row.created_by_name || '—' },
    { key: 'subject', title: t('lettersColSubject'), className: 'max-w-[240px] truncate' },
    { key: 'stamp_status', title: t('lettersColStamp'), render: (row) => <StampBadge row={row} /> },
    { key: 'status', title: t('lettersColStatus'), render: (row) => <StatusBadge row={row} /> },
    {
      key: 'actions',
      title: t('lettersColActions'),
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => onOpen(row.id)} aria-label={`${t('letterOpen')} ${row.letter_number}`}>
            <FolderOpen size={14} aria-hidden />
            {t('letterOpen')}
          </Button>
          {canDecideRow(row) ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1 text-primary"
                disabled={working}
                onClick={() => void approveRowStamp(row)}
                aria-label={`${t('letterStampApprove')} ${row.letter_number}`}
              >
                <Stamp size={14} aria-hidden />
                {t('letterStampApprove')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1 text-destructive"
                disabled={working}
                onClick={() => setRejectTarget(row)}
                aria-label={`${t('letterStampReject')} ${row.letter_number}`}
              >
                <XCircle size={14} aria-hidden />
                {t('letterStampReject')}
              </Button>
            </>
          ) : null}
          {!pendingOnly && canEdit && row.status === 'active' ? (
            <Button type="button" variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => ask(row, 'cancel')} aria-label={`${t('letterCancel')} ${row.letter_number}`}>
              <Ban size={14} aria-hidden />
              {t('letterCancel')}
            </Button>
          ) : null}
          {!pendingOnly && canEdit && row.status === 'cancelled' ? (
            <Button type="button" variant="ghost" size="sm" className="gap-1 text-primary" onClick={() => ask(row, 'restore')} aria-label={`${t('letterRestore')} ${row.letter_number}`}>
              <RotateCcw size={14} aria-hidden />
              {t('letterRestore')}
            </Button>
          ) : null}
          {!pendingOnly && permissions.can_delete ? (
            <Button type="button" variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => ask(row, 'delete')} aria-label={`${t('letterDelete')} ${row.letter_number}`}>
              <Trash2 size={14} aria-hidden />
              {t('letterDelete')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const total = list.data?.total ?? 0;
  const dialog = ROW_ACTIONS[target?.action ?? 'cancel'];

  return (
    <div className="flex flex-col">
      <FilterBar filters={filters} onChange={updateFilters} showStatusFilter={!pendingOnly} />
      <BaseTable
        ariaLabel={t('lettersTableLabel')}
        data={list.data?.rows ?? []}
        columns={columns}
        rowKey={(row) => row.id}
        isLoading={list.isLoading}
        errorMessage={list.error ? t('lettersListError') : undefined}
        onRetry={() => void list.refetch()}
        emptyMessage={t(pendingOnly ? 'lettersPendingEmpty' : 'lettersEmpty')}
        emptyDescription={t(pendingOnly ? 'lettersPendingEmptyHint' : 'lettersEmptyHint')}
      />
      {total > PAGE_SIZE ? (
        <SimplePagination className="p-3" totalItems={total} pageSize={PAGE_SIZE} currentPage={page} onPageChange={(next) => setPage(next)} />
      ) : null}
      <DestructiveConfirmDialog
        open={dialogOpen && target?.action !== 'restore'}
        title={t(dialog.confirmTitle, { number: target?.row.letter_number ?? '' })}
        description={t(dialog.confirmBody)}
        confirmLabel={t(dialog.label)}
        pendingLabel={t(dialog.pending)}
        pending={working}
        onOpenChange={(open) => {
          if (!open) setDialogOpen(false);
        }}
        onConfirm={() => void confirmAction()}
      />
      <LetterRestoreConfirmDialog
        open={dialogOpen && target?.action === 'restore'}
        letterNumber={target?.row.letter_number ?? ''}
        pending={working}
        onOpenChange={(open) => {
          if (!open) setDialogOpen(false);
        }}
        onConfirm={() => void confirmAction()}
      />
      <LetterStampRejectDialog
        open={Boolean(rejectTarget)}
        letterNumber={rejectTarget?.letter_number ?? ''}
        pending={working}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        onConfirm={confirmRejectStamp}
      />
    </div>
  );
}
