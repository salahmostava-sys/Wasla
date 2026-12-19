import { useTemporalContext } from '@app/providers/TemporalContext';
import attendanceService from '@services/attendanceService';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { CalendarPlus, Search } from 'lucide-react';
import { Skeleton, SkeletonPage } from '@shared/components/ui/skeleton';
import { Card, CardContent } from '@shared/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { defaultQueryRetry } from '@shared/lib/query';
import { expectedReturnDate, type AbsenceRequest } from '@shared/lib/leaveAbsence';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import { downloadAoaWorkbook } from '@shared/lib/xlsx';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { PageAccessDeniedState } from '@shared/components/PageAccessState';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useLanguage } from '@app/providers/LanguageContext';
import { usePermissions } from '@shared/hooks/usePermissions';
import { uiLocale } from '@shared/lib/formatters';
import { useLeaveBalances } from '@modules/leaves/hooks/useLeaveBalances';
import { useInvalidateAbsence, useLeaveAbsence } from '@modules/leaves/hooks/useLeaveAbsence';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { LeaveBalanceTable } from '@modules/leaves/components/LeaveBalanceTable';
import { LeaveLedgerDrawer } from '@modules/leaves/components/LeaveLedgerDrawer';
import { OpeningBalanceImport } from '@modules/leaves/components/OpeningBalanceImport';
import { LeaveRequestDialog } from '@modules/leaves/components/LeaveRequestDialog';
import { LeaveRequestsTable } from '@modules/leaves/components/LeaveRequestsTable';
import { LeaveSettlementDialog } from '@modules/leaves/components/LeaveSettlementDialog';
import { AbsenceOverview } from '@modules/leaves/components/AbsenceOverview';
import { AbsenceRegister } from '@modules/leaves/components/AbsenceRegister';
import { RecordReturnDialog } from '@modules/leaves/components/RecordReturnDialog';
import { TravelDetailsDialog } from '@modules/leaves/components/TravelDetailsDialog';
import type { LeaveBalance, LeaveRequestRow } from '@modules/leaves/types/leave.types';

type PageTab = 'absence' | 'requests' | 'balances';
const isLeaveTab = (value: string | null): value is PageTab =>
  value === 'absence' || value === 'requests' || value === 'balances';

const exportHeaders = (t: TFunction) => [
  t('leaveRepresentative'),
  t('leaveOpening'),
  t('leaveAccrued'),
  t('leaveCarryover'),
  t('leaveAdjustments'),
  t('leaveUsed'),
  t('leaveEncashed'),
  t('leaveSettled'),
  t('leaveReserved'),
  t('leaveAvailable'),
];

function buildExportRows(balances: LeaveBalance[], t: TFunction): Array<Array<string | number>> {
  return [
    exportHeaders(t),
    ...balances.map((row) => [
      row.employee_name,
      row.opening_days,
      row.accrued_days,
      row.carryover_days,
      row.adjustment_days,
      row.used_days,
      row.encashed_days,
      row.settled_days,
      row.pending_days,
      row.available_days,
    ]),
  ];
}

/** Leave-type names for the absence register, fetched only when a listed absence has a type. */
function useLeaveTypeNames(uid: string, onAbsenceTab: boolean, requests: AbsenceRequest[]) {
  const { i18n } = useTranslation();
  const leaveTypesQuery = useQuery({
    queryKey: leaveQueryKeys.types(uid),
    queryFn: () => leaveService.getLeaveTypes(),
    enabled: onAbsenceTab && requests.some((request) => Boolean(request.leave_type_id)),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  return useMemo(() => {
    const english = i18n.language.startsWith('en');
    return new Map(
      (leaveTypesQuery.data ?? []).map((type) => [type.id, (english && type.name_en) || type.name_ar]),
    );
  }, [leaveTypesQuery.data, i18n.language]);
}

/** بحث الترويسة يصفّي المندوبين في تبويب الغياب أيضاً. */
function filterAbsenceBySearch(
  absence: Pick<ReturnType<typeof useLeaveAbsence>, 'requests' | 'followUps'>,
  search: string,
) {
  const term = search.trim().toLowerCase();
  const matches = (name: string) => !term || name.toLowerCase().includes(term);
  return {
    visibleAbsence: absence.requests.filter((request) => matches(request.employee_name)),
    visibleFollowUps: absence.followUps.filter((item) => matches(item.request.employee_name)),
  };
}

export default function LeavesPage() {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { authLoading, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { tab, onTabChange } = useUrlTab(isLeaveTab, 'balances', { replace: false });
  const { balances, lowBalanceCount, policy, loading, error, search, setSearch, permissions, refetch } =
    useLeaveBalances();
  const [ledgerFor, setLedgerFor] = useState<LeaveBalance | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [settleFor, setSettleFor] = useState<LeaveBalance | null>(null);
  const absence = useLeaveAbsence(tab === 'absence' && permissions.can_view);
  const invalidateAbsence = useInvalidateAbsence();
  const [recordFor, setRecordFor] = useState<AbsenceRequest | null>(null);
  const [suggestedReturn, setSuggestedReturn] = useState<string | null>(null);
  const [travelFor, setTravelFor] = useState<AbsenceRequest | null>(null);
  const leaveTypeNames = useLeaveTypeNames(uid, tab === 'absence', absence.requests);
  const { visibleAbsence, visibleFollowUps } = filterAbsenceBySearch(absence, search);
  // إجازة اعتُمدت بعد انتهائها (مرضية تُدخل بعد رجوع المندوب) كانت ستظهر «متأخراً»
  // فوراً بتنبيه عاجل: نسأل عن المباشرة مباشرة، مقترحين موعد العودة المتوقع.
  const handleApproved = (row: LeaveRequestRow) => {
    if (row.end_date >= absence.today) return;
    setSuggestedReturn(expectedReturnDate(row.end_date));
    setRecordFor(absenceFromRequest(row));
  };
  const openImport = () => setImportOpen(true);
  const refreshAbsence = () => {
    invalidateAbsence().catch((error) => logError('[Leaves] absence refresh failed', error));
  };

  const handleExport = async () => {
    try {
      await downloadAoaWorkbook(buildExportRows(balances, t), {
        sheetName: t('leaveBalancesTitle'),
        fileName: 'leave_balances.xlsx',
      });
      toast.success(t('leaveExportSuccess'));
    } catch (error) {
      logError('[Leaves] export failed', error);
      toast.error(t('leaveExportFailed'));
    }
  };

  const blocked = renderAccessGate(authLoading, permissions.can_view, t);
  if (blocked) return blocked;

  function renderAbsenceTab() {
    return (
      <TabsContent value="absence" className="flex flex-col gap-4">
        <AbsenceOverview
          followUps={visibleFollowUps}
          hintsByRequest={absence.hintsByRequest}
          loading={absence.loading}
          canRecord={permissions.can_edit}
          onRecordReturn={setRecordFor}
        />
        <Card className="border-border/60 shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <AbsenceRegister
              requests={visibleAbsence}
              today={absence.today}
              leaveTypeNames={leaveTypeNames}
              canRecord={permissions.can_edit}
              onRecordReturn={setRecordFor}
              onEditTravel={setTravelFor}
              loading={absence.loading}
              errorMessage={absence.error ? getErrorMessage(absence.error) : undefined}
              onRetry={() => {
                absence.refetch().catch((error) => logError('[Leaves] absence refresh failed', error));
              }}
            />
          </CardContent>
        </Card>
      </TabsContent>
    );
  }

  function renderBalancesTab() {
    return (
      <TabsContent value="balances">
        <Card className="border-border/60 shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <LeaveBalanceTable
              balances={balances}
              loading={loading}
              hasError={Boolean(error)}
              onRetry={() => {
                refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
              }}
              onOpenLedger={setLedgerFor}
              onSettle={permissions.can_approve ? setSettleFor : undefined}
              policy={policy}
            />
          </CardContent>
        </Card>
      </TabsContent>
    );
  }

  function renderRequestsTab() {
    return (
      <TabsContent value="requests">
        <Card className="border-border/60 shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <LeaveRequestsTable
              canApprove={Boolean(permissions.can_approve)}
              canEdit={permissions.can_edit}
              onApproved={handleApproved}
              onChanged={() => {
                refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
                // الاعتماد والإلغاء يغيّران من غائب ومن له تنبيه عودة.
                refreshAbsence();
              }}
            />
          </CardContent>
        </Card>
      </TabsContent>
    );
  }

  return (
    <div className="ds-page-stack w-full" dir={isRTL ? 'rtl' : 'ltr'}>
      <LeaveOverview
        uid={uid}
        today={absence.today}
        lowCount={settledValue(loading, error, lowBalanceCount)}
        lowLoading={loading}
        onImport={permissions.can_edit ? openImport : undefined}
        onExport={handleExport}
      />
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList className="w-full sm:w-fit rounded-2xl border border-border bg-muted/40 p-1 [&_button]:flex-1 [&_button]:min-h-10 [&_button]:rounded-xl [&_button]:px-4">
          <TabsTrigger value="requests">{t('leaveRequestsTab')}</TabsTrigger>
          <TabsTrigger value="balances">{t('leaveBalancesTab')}</TabsTrigger>
          <TabsTrigger value="absence">{t('leaveShortAbsence')}</TabsTrigger>
        </TabsList>
        <LeavePageActions
          showSearch={tab !== 'requests'}
          policy={policy}
          search={search}
          setSearch={setSearch}
          permissions={permissions}
          loading={loading}
          error={error}
          setRequestOpen={setRequestOpen}
        />

        {renderAbsenceTab()}

        {renderRequestsTab()}

        {renderBalancesTab()}
      </Tabs>

      <LeavePageLedger ledgerFor={ledgerFor} setLedgerFor={setLedgerFor} />

      <RecordReturnDialog
        request={recordFor}
        hintDate={hintFor(recordFor, absence.hintsByRequest)}
        suggestedDate={suggestedReturn}
        onClose={() => {
          setRecordFor(null);
          setSuggestedReturn(null);
        }}
        onSaved={refreshAbsence}
      />

      <TravelDetailsDialog request={travelFor} onClose={() => setTravelFor(null)} onSaved={refreshAbsence} />

      <LeaveSettlementDialog
        balance={settleFor}
        onClose={() => setSettleFor(null)}
        onSettled={() => {
          refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
        }}
      />

      <LeaveRequestDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onCreated={() => {
          refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
          queryClient
            .invalidateQueries({ queryKey: leaveQueryKeys.requests(uid) })
            .catch((error) => logError('[Leaves] requests refresh failed', error));
          onTabChange('requests');
        }}
        policy={policy}
        balances={balances}
        contextLoading={loading}
        contextError={error}
        onRetryContext={() => {
          refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
        }}
      />

      <OpeningBalanceImport
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          refetch().catch((error) => logError('[Leaves] balance refresh failed', error));
        }}
      />
    </div>
  );
}

/** Loading and access-denied states; null once the page can render. */
function renderAccessGate(authLoading: boolean, canView: boolean, t: TFunction) {
  if (authLoading) return <SkeletonPage label={t('loading')} />;
  return canView ? null : <PageAccessDeniedState message={t('leaveAccessDenied')} />;
}

function hintFor(request: AbsenceRequest | null, hints: Map<string, string>): string | null {
  return request ? hints.get(request.id) ?? null : null;
}

/** A count is shown only once its source loaded without error. */
function settledValue(loading: boolean, error: unknown, value: number): number | undefined {
  return loading || error ? undefined : value;
}

function absenceFromRequest(row: LeaveRequestRow): AbsenceRequest {
  return {
    id: row.id,
    employee_id: row.employee_id,
    employee_name: row.employees?.name ?? '',
    status: row.status,
    start_date: row.start_date,
    end_date: row.end_date,
    returned_on: row.returned_on ?? null,
    is_travel: Boolean(row.is_travel),
    exit_reentry_visa_expiry: row.exit_reentry_visa_expiry ?? null,
    leave_type_id: row.leave_type_id,
  };
}

function formatDays(days: number) {
  return days.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function LeavePageActions({
  showSearch,
  policy,
  search,
  setSearch,
  permissions,
  loading,
  error,
  setRequestOpen,
}: Readonly<
  Pick<
    ReturnType<typeof useLeaveBalances>,
    'policy' | 'search' | 'setSearch' | 'permissions' | 'loading' | 'error'
  > & {
    showSearch: boolean;
    setRequestOpen: (value: boolean) => void;
  }
>) {
  const { t } = useTranslation();
  return (
    <div className="mt-4 flex items-center gap-2 flex-wrap">
      {showSearch ? <LeaveSearchBox search={search} setSearch={setSearch} /> : null}
      {permissions.can_edit && (
        <Button
          type="button"
          onClick={() => setRequestOpen(true)}
          disabled={loading || Boolean(error)}
          className="gap-2 font-bold shadow-sm h-9"
          size="sm"
        >
          <CalendarPlus size={16} />
          {t('leaveRequest')}
        </Button>
      )}
      <LeavePolicySummary policy={policy} />
    </div>
  );
}

function LeaveSearchBox({ search, setSearch }: Readonly<{ search: string; setSearch: (value: string) => void }>) {
  const { t } = useTranslation();
  const hasTerm = Boolean(search.trim());
  return (
    <div className="relative w-full min-w-0 sm:w-[260px]">
      <Search
        size={14}
        className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
      />
      <Input
        aria-label={t('leaveSearchLabel')}
        placeholder={t('leaveSearchPlaceholder')}
        className={`h-9 ps-8 text-xs ${hasTerm ? 'pe-[3.5rem]' : 'pe-3'}`}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {hasTerm ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute end-1 top-1/2 -translate-y-1/2 h-7 px-2 text-xs text-muted-foreground"
          onClick={() => setSearch('')}
        >
          {t('leaveClear')}
        </Button>
      ) : null}
    </div>
  );
}

function LeavePolicySummary({ policy }: Readonly<Pick<ReturnType<typeof useLeaveBalances>, 'policy'>>) {
  const { t } = useTranslation();
  return (
    <span className="text-xs text-muted-foreground">
      {policy
        ? t('leavePolicySummary', {
          before: formatDays(policy.days_before_threshold),
          after: formatDays(policy.days_after_threshold),
          years: policy.seniority_threshold_years,
        })
        : t('leavePolicyDefault')}
    </span>
  );
}

function LeavePageLedger({
  ledgerFor,
  setLedgerFor,
}: Readonly<{
  ledgerFor: LeaveBalance | null;
  setLedgerFor: (value: LeaveBalance | null) => void;
}>) {
  return (
    <LeaveLedgerDrawer
      employeeId={ledgerFor?.employee_id ?? null}
      employeeName={ledgerFor?.employee_name ?? ''}
      onClose={() => setLedgerFor(null)}
    />
  );
}

const requestMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit',
});

/** Created in the selected Riyadh month; an unparsable timestamp never counts (and never throws). */
function createdInMonth(createdAt: string | null | undefined, month: string): boolean {
  const created = createdAt ? new Date(createdAt) : null;
  return created !== null && !Number.isNaN(created.getTime()) && requestMonth.format(created) === month;
}

function LeaveOverview({ uid, today, lowCount, lowLoading, onExport, onImport }: Readonly<{
  uid: string;
  today: string;
  lowCount?: number;
  lowLoading: boolean;
  onExport: () => Promise<void>;
  onImport?: () => void;
}>) {
  const { t, i18n } = useTranslation();
  const { enabled } = useAuthQueryGate();
  const { permissions: attendancePermissions } = usePermissions('attendance');
  const { selectedMonth } = useTemporalContext();
  const date = new Date(`${selectedMonth}-01T12:00:00Z`);
  const locale = uiLocale(i18n.language);
  const month = date.toLocaleDateString(locale, { month: 'long' });
  const requests = useQuery({
    queryKey: leaveQueryKeys.requests(uid),
    queryFn: () => leaveService.getRequests(),
    enabled,
    select: rows => rows.filter(row => createdInMonth(row.created_at, selectedMonth)).length,
    staleTime: 5 * 60_000,
    retry: defaultQueryRetry,
  });
  const attendance = useQuery({
    queryKey: ['attendance', uid, 'leave-count', today],
    queryFn: () => attendanceService.getAttendanceStatusRange(today, today),
    // RLS hides attendance from users without attendance.view: an empty result would read as a false «0».
    enabled: enabled && attendancePermissions.can_view,
    select: rows => rows.filter(row => row.status === 'leave').length,
    staleTime: 5 * 60_000,
    retry: defaultQueryRetry,
  });
  const metrics = [
    { label: t('leaveMonthRequests', { month }), value: requests.data, loading: requests.isLoading, hint: t('leaveSubmittedHint') },
    {
      label: t('leaveTodayCount'),
      value: attendancePermissions.can_view ? attendance.data : undefined,
      loading: attendancePermissions.can_view && attendance.isLoading,
      hint: t('leaveTodaySource'),
    },
    { label: t('leaveLowCount'), value: lowCount, loading: lowCount === undefined && lowLoading, hint: t('leaveLowHint') },
  ];
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-sm font-bold">{t('leaveMonthHeading', {
          month: date.toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
        })}</h1>
        <FileActionsMenu
          onExport={onExport}
          onImportFile={onImport}
          labels={{ export: t('leaveExportBalances'), import: t('leaveOpeningBalances') }}
        />
      </div>
      <dl className="grid gap-3 md:grid-cols-3 lg:gap-5">
        {metrics.map(({ label, value, loading, hint }) => (
          <div key={label} className="grid grid-cols-[1fr_auto] items-center gap-1 rounded-2xl border border-border bg-card p-4 shadow-sm md:block lg:p-5">
            <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
            <dd className="row-span-2 text-3xl font-extrabold tabular-nums text-foreground md:my-1">
              {loading ? <Skeleton className="h-9 w-12" /> : (value ?? '—')}
            </dd>
            <dd className="text-xs leading-5 text-muted-foreground">{hint}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
