import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';
import { toast } from '@shared/components/ui/sonner';
import { Search, RefreshCw, X, Activity, User } from 'lucide-react';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { Badge } from '@shared/components/ui/badge';
import { Skeleton } from '@shared/components/ui/skeleton';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import { format } from 'date-fns';
import { settingsHubService } from '@services/settingsHubService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import {
  ActivityLogPagination,
  DEFAULT_ACTIVITY_LOG_PAGE_SIZE,
  isActivityLogPageSize,
} from './ActivityLogPagination';

import {
  type UserProfile,
  type AuditLog,
  type ReferenceLabels,
  actionLabels,
  auditSnapshot,
  buildChangeSummary,
  changedEntries,
  collectAuditReferenceIds,
  isAuditActionFilter,
  isAuditTableFilter,
  payloadEntries,
  tableLabels,
} from '@modules/settings/lib/activityLog';
import { ActivityLogRow } from './ActivityLogRow';
import { useTl } from '@app/i18n/literals';

const SKELETON_ROWS = Array.from({ length: 6 }, (_, i) => `skeleton-row-${i}`);

export default function ActivityLogContent() {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = usePersistentState(
    'table:activity-log:page-size:v1',
    DEFAULT_ACTIVITY_LOG_PAGE_SIZE,
    isActivityLogPageSize,
  );
  const [search, setSearch] = usePersistentState('table:activity-log:search:v1', '', isStringValue);
  const [filterAction, setFilterAction] = usePersistentState(
    'table:activity-log:action:v1',
    'all',
    isAuditActionFilter,
  );
  const [filterTable, setFilterTable] = usePersistentState(
    'table:activity-log:table:v1',
    'all',
    isAuditTableFilter,
  );
  const [filterUserId, setFilterUserId] = usePersistentState(
    'table:activity-log:user:v1',
    'all',
    isStringValue,
  );
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Wrappers: reset page to 0 when any filter changes (avoids double re-render from useEffect)
  const handleSetFilterAction = (v: string) => {
    setFilterAction(v);
    setPage(0);
    setExpandedId(null);
  };
  const handleSetFilterTable = (v: string) => {
    setFilterTable(v);
    setPage(0);
    setExpandedId(null);
  };
  const handleSetFilterUserId = (v: string) => {
    setFilterUserId(v);
    setPage(0);
    setExpandedId(null);
  };
  const handleSetSearch = (v: string) => {
    setSearch(v);
    setPage(0);
  };
  const handleSetPage = (n: number) => {
    setPage(n);
    setExpandedId(null);
  };
  const changePageSize = (size: number) => {
    setPageSize(size);
    setPage(0);
    setExpandedId(null);
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch distinct users who appear in audit logs (for the user filter dropdown)
  const { data: auditUsers = [], isSuccess: auditUsersLoaded } = useQuery<UserProfile[]>({
    queryKey: settingsQueryKeys.auditUsers(uid),
    enabled,
    queryFn: async () => {
      const profiles = await settingsHubService.getAuditUsers();
      return profiles;
    },
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (
      auditUsersLoaded &&
      filterUserId !== 'all' &&
      !auditUsers.some((user) => user.id === filterUserId)
    ) {
      setFilterUserId('all');
    }
  }, [auditUsers, auditUsersLoaded, filterUserId, setFilterUserId]);

  const {
    data: logsData,
    isLoading: loading,
    isError,
    isFetching,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: settingsQueryKeys.activityLog(
      uid,
      page,
      pageSize,
      filterAction,
      filterTable,
      filterUserId,
      debouncedSearch,
    ),
    enabled,
    queryFn: async () => {
      const { rows: data, total: count } = await settingsHubService.getAuditLogs(
        page * pageSize,
        (page + 1) * pageSize - 1,
        filterAction,
        filterTable,
        debouncedSearch,
        filterUserId,
      );

      const userIds = [...new Set((data || []).map((l) => l.user_id).filter(Boolean))] as string[];
      const profileMap: Record<string, { name: string | null; email: string | null }> = {};
      if (userIds.length > 0) {
        const profiles = await settingsHubService.getAuditProfilesByIds(userIds);
        profiles.forEach((p) => {
          profileMap[p.id] = { name: p.name, email: p.email };
        });
      }

      const rows = auditRowsWithProfiles(data, profileMap);
      const referenceLabels = await settingsHubService.getAuditReferenceLabels(
        collectAuditReferenceIds(rows),
      );

      return {
        rows,
        total: count || 0,
        referenceLabels,
      };
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
  });

  const {
    rows: logs,
    total: totalCount,
    referenceLabels,
  } = logsData ?? { rows: [], total: 0, referenceLabels: {} };

  useEffect(() => {
    if (!logsData) return;
    if (totalCount === 0) {
      if (page !== 0) setPage(0);
      return;
    }
    const lastAvailablePage = Math.ceil(totalCount / pageSize) - 1;
    if (page > lastAvailablePage) {
      setPage(lastAvailablePage);
      setExpandedId(null);
    }
  }, [logsData, page, pageSize, totalCount]);

  const handleExport = async () => {
    try {
      // Same filters as the visible table (including the debounced search it queried with).
      const { rows: data, truncated } = await settingsHubService.getAuditLogsForExport(filterAction, filterTable, debouncedSearch, filterUserId);
      if (!data.length) return;
      const rows = data.map(auditExportRow);
      await downloadJsonWorkbook(rows, {
        sheetName: 'سجل النشاطات',
        fileName: `سجل_النشاطات_${format(new Date(), 'yyyy-MM-dd')}.xlsx`,
      });
      if (truncated) toast.warning(t('activityExportTruncated', { count: data.length }));
    } catch (err) {
      logError('[ActivityLog] export failed', err);
      toast.error(t('activityExportError'));
    }
  };

  const totalPages = Math.ceil(totalCount / pageSize);
  const activeFilters = [
    Boolean(search.trim()),
    filterAction !== 'all',
    filterTable !== 'all',
    filterUserId !== 'all',
  ].filter(Boolean).length;
  const resetFilters = () => {
    setSearch('');
    setFilterAction('all');
    setFilterTable('all');
    setFilterUserId('all');
    setPage(0);
    setExpandedId(null);
  };

  return (
    <div className="space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      <ActivityLogHeader
        activeFilters={activeFilters}
        totalCount={totalCount}
        isFetching={isFetching}
        refetchLogs={refetchLogs}
        handleExport={handleExport}
      />

      <ActivityLogFilters
        isRTL={isRTL}
        search={search}
        handleSetSearch={handleSetSearch}
        auditUsers={auditUsers}
        filterUserId={filterUserId}
        handleSetFilterUserId={handleSetFilterUserId}
        filterAction={filterAction}
        handleSetFilterAction={handleSetFilterAction}
        filterTable={filterTable}
        handleSetFilterTable={handleSetFilterTable}
        activeFilters={activeFilters}
        resetFilters={resetFilters}
      />

      {/* Table */}
      <div className="rounded-xl overflow-hidden shadow-card">
        <ActivityLogPagination
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          isRTL={isRTL}
          onPageChange={handleSetPage}
          onPageSizeChange={changePageSize}
        />
        <ActivityLogTable
          loading={loading}
          isError={isError}
          isFetching={isFetching}
          refetchLogs={refetchLogs}
          logs={logs}
          referenceLabels={referenceLabels}
          expandedId={expandedId}
          setExpandedId={setExpandedId}
          activeFilters={activeFilters}
          resetFilters={resetFilters}
        />

        {totalPages > 1 && (
          <ActivityLogPagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            isRTL={isRTL}
            onPageChange={handleSetPage}
            onPageSizeChange={changePageSize}
          />
        )}
      </div>
    </div>
  );
}

function auditRowsWithProfiles(
  data: Awaited<ReturnType<typeof settingsHubService.getAuditLogs>>['rows'],
  profileMap: Record<string, { name: string | null; email: string | null }>,
) {
  return (data || []).map((l) => ({
    ...l,
    old_value: auditSnapshot(l.old_value),
    new_value: auditSnapshot(l.new_value),
    profile: l.user_id ? (profileMap[l.user_id] ?? null) : null,
  }));
}

function auditExportRow(
  l: Awaited<ReturnType<typeof settingsHubService.getAuditLogsForExport>>['rows'][number],
) {
  const entry = {
    ...l,
    old_value: auditSnapshot(l.old_value),
    new_value: auditSnapshot(l.new_value),
  };
  return {
    التاريخ: format(new Date(l.created_at), 'yyyy-MM-dd HH:mm:ss'),
    'اسم المستخدم': l.user_name ?? '',
    'البريد الإلكتروني': l.user_email ?? '',
    الوحدة: auditExportLabel(tableLabels, l.table_name),
    العملية: auditExportLabel(actionLabels, l.action),
    'ملخص التغيير': buildChangeSummary(entry),
    'تفاصيل التغيير': JSON.stringify(
      l.action === 'UPDATE' ? changedEntries(entry) : payloadEntries(entry),
    ),
    'معرف السجل': l.record_id ?? '',
  };
}

function ActivityLogFilters({
  isRTL,
  search,
  handleSetSearch,
  auditUsers,
  filterUserId,
  handleSetFilterUserId,
  filterAction,
  handleSetFilterAction,
  filterTable,
  handleSetFilterTable,
  activeFilters,
  resetFilters,
}: Readonly<{
  isRTL: boolean;
  search: string;
  handleSetSearch: (value: string) => void;
  auditUsers: UserProfile[];
  filterUserId: string;
  handleSetFilterUserId: (value: string) => void;
  filterAction: string;
  handleSetFilterAction: (value: string) => void;
  filterTable: string;
  handleSetFilterTable: (value: string) => void;
  activeFilters: number;
  resetFilters: () => void;
}>) {
  const tl = useTl();
  function renderAuditUserFilter() {
    return (
      <Select value={filterUserId} onValueChange={handleSetFilterUserId}>
        <SelectTrigger aria-label={tl('المستخدم')} className="h-8 text-xs w-44">
          <User size={11} className="me-1 text-muted-foreground flex-shrink-0" />
          <SelectValue placeholder={tl('كل المستخدمين')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{tl('كل المستخدمين')}</SelectItem>
          {auditUsers.map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.name || u.email?.split('@')[0] || u.id.slice(0, 8)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <div className="rounded-xl p-3 flex flex-wrap items-center gap-3 bg-field-bg border border-field">
      {/* Search */}
      <div className="relative flex-1 min-w-[180px]">
        <Search
          size={13}
          className={`absolute top-1/2 -translate-y-1/2 text-muted-foreground ${isRTL ? 'right-3' : 'left-3'}`}
        />
        <Input
          value={search}
          onChange={(e) => handleSetSearch(e.target.value)}
          aria-label={tl('البحث في سجل النشاط')}
          placeholder={tl('بحث بالاسم أو رقم الخطاب أو السجل…')}
          className={`h-8 text-sm ${isRTL ? 'pr-8' : 'pl-8'}`}
        />
      </div>

      {/* User filter */}
      {auditUsers.length > 0 && renderAuditUserFilter()}

      {/* Action filter */}
      <Select value={filterAction} onValueChange={handleSetFilterAction}>
        <SelectTrigger aria-label={tl('العملية')} className="h-8 text-xs w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{tl('كل العمليات')}</SelectItem>
          {Object.entries(actionLabels).map(([action, label]) => (
            <SelectItem key={action} value={action}>
              {label.ar}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Table filter */}
      <Select value={filterTable} onValueChange={handleSetFilterTable}>
        <SelectTrigger aria-label={tl('الوحدة')} className="h-8 text-xs w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{tl('كل الوحدات')}</SelectItem>
          {Object.entries(tableLabels).map(([key, label]) => (
            <SelectItem key={key} value={key}>
              {label.ar}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Clear filters */}
      {activeFilters > 0 && (
        <Button
          variant="ghost"
          type="button"
          onClick={resetFilters}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
        >
          <X size={12} />{' '}{tl('مسح')}
          <Badge
            variant="secondary"
            className="h-4 w-4 p-0 flex items-center justify-center text-xs"
          >
            {activeFilters}
          </Badge>
        </Button>
      )}
    </div>
  );
}

type ActivityLogTableProps = Readonly<{
  loading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetchLogs: () => Promise<unknown>;
  logs: AuditLog[];
  referenceLabels: ReferenceLabels;
  expandedId: string | null;
  setExpandedId: (value: string | null) => void;
  activeFilters: number;
  resetFilters: () => void;
}>;

function ActivityLogTable({
  loading,
  isError,
  isFetching,
  refetchLogs,
  logs,
  referenceLabels,
  expandedId,
  setExpandedId,
  activeFilters,
  resetFilters,
}: ActivityLogTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="data-table block w-full [&>tbody>tr>td]:!h-auto md:table">
        <thead className="hidden md:table-header-group">
          <tr className="bg-muted border-b border-border">
            {['التوقيت', 'بواسطة', 'العملية', 'القسم', 'ما الذي تغيّر؟'].map((h) => (
              <th
                key={h}
                className={`text-muted-foreground py-3 px-1.5 text-xs font-semibold whitespace-nowrap text-start ${h === 'ما الذي تغيّر؟' ? '' : 'md:w-px'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block bg-background md:table-row-group">
          <ActivityLogSkeletonRows loading={loading} />
          {/* Empty state */}
          <ActivityLogErrorRows
            isError={isError}
            isFetching={isFetching}
            refetchLogs={refetchLogs}
          />
          <ActivityLogEmptyRows
            visible={!loading && !isError && logs.length === 0}
            activeFilters={activeFilters}
            resetFilters={resetFilters}
          />

          {/* Log rows */}
          {!loading &&
            logs.map((log) => (
              <ActivityLogRow
                key={log.id}
                log={log}
                referenceLabels={referenceLabels}
                expanded={expandedId === log.id}
                onToggle={() => setExpandedId(expandedId === log.id ? null : log.id)}
              />
            ))}
        </tbody>
      </table>
    </div>
  );
}
function ActivityLogSkeletonRows({ loading }: Pick<ActivityLogTableProps, 'loading'>) {
  return (
    loading &&
    SKELETON_ROWS.map((k) => (
      <tr className="border-b border-border" key={k}>
        <td className="py-3 px-1.5">
          <Skeleton className="h-4 w-28" />
        </td>
        <td className="py-3 px-1.5">
          <Skeleton className="h-4 w-32" />
        </td>
        <td className="py-3 px-1.5">
          <Skeleton className="h-5 w-14 rounded-full" />
        </td>
        <td className="py-3 px-1.5">
          <Skeleton className="h-4 w-20" />
        </td>
        <td className="py-3 px-1.5">
          <Skeleton className="h-4 w-40" />
        </td>
      </tr>
    ))
  );
}

function ActivityLogErrorRows({
  isError,
  isFetching,
  refetchLogs,
}: Pick<ActivityLogTableProps, 'isError' | 'isFetching' | 'refetchLogs'>) {
  const tl = useTl();
  return (
    isError && (
      <tr>
        <td colSpan={5} className="p-6">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
          >
            <span>{tl('تعذر تحميل سجل النشاط. أعد المحاولة لعرض أحدث التغييرات.')}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() =>
                refetchLogs().catch((error) => logError('[ActivityLog] refresh failed', error))
              }
            >
              {tl('إعادة المحاولة')}
            </Button>
          </div>
        </td>
      </tr>
    )
  );
}

function ActivityLogEmptyRows({
  visible,
  activeFilters,
  resetFilters,
}: Pick<ActivityLogTableProps, 'activeFilters' | 'resetFilters'> & { visible: boolean }) {
  const tl = useTl();
  return (
    visible && (
      <tr>
        <td colSpan={5} className="ta-td p-12">
          <Activity size={32} className="mx-auto mb-3 opacity-20 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {activeFilters > 0 ? tl('لا توجد نتائج مطابقة') : tl('لا توجد سجلات')}
          </p>
          {activeFilters > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={resetFilters}
            >
              {tl('مسح الفلاتر')}
            </Button>
          )}
        </td>
      </tr>
    )
  );
}

function ActivityLogHeader({
  activeFilters,
  totalCount,
  isFetching,
  refetchLogs,
  handleExport,
}: Readonly<{
  activeFilters: number;
  totalCount: number;
  isFetching: boolean;
  refetchLogs: () => Promise<unknown>;
  handleExport: () => Promise<void>;
}>) {
  const tl = useTl();
  return (
    <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-border">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-primary/10 text-primary">
        <Activity size={20} />
      </div>
      <div className="min-w-0 flex-1 basis-36">
        <h2 className="text-lg font-bold text-foreground">{tl('سجل النشاط')}</h2>
        <p className="text-xs text-muted-foreground">
          {activeFilters > 0
            ? tl('{{value}} نتيجة مطابقة', { value: totalCount.toLocaleString('en-US') })
            : tl('{{value}} سجل محفوظ', { value: totalCount.toLocaleString('en-US') })}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {tl('من قام بالتغيير، وماذا تغيّر • آخر شهرين')}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2 ms-auto">
        <Button
          variant="outline"
          size="sm"
          className="gap-2 h-8"
          disabled={isFetching}
          onClick={() =>
            refetchLogs().catch((error) => logError('[ActivityLog] refresh failed', error))
          }
        >
          <RefreshCw size={13} />{' '}{tl('تحديث')}
        </Button>
        <FileActionsMenu onExport={handleExport} />
      </div>
    </div>
  );
}

function auditExportLabel(labels: Record<string, { ar: string }>, key: string): string {
  return labels[key]?.ar || key;
}
