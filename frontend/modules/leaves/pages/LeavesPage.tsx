import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { CalendarCheck, CalendarDays, CalendarPlus, Hourglass, Search, UploadCloud, Wallet } from 'lucide-react';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { Card, CardContent } from '@shared/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { defaultQueryRetry } from '@shared/lib/query';
import { expectedReturnDate, type AbsenceRequest } from '@shared/lib/leaveAbsence';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import { downloadAoaWorkbook } from '@shared/lib/xlsx';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { PageAccessDeniedState } from '@shared/components/PageAccessState';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useLanguage } from '@app/providers/LanguageContext';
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

export default function LeavesPage() {
  const { t, i18n } = useTranslation();
  const { isRTL } = useLanguage();
  const { authLoading, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { balances, totals, policy, loading, error, search, setSearch, permissions, refetch } =
    useLeaveBalances();
  const [ledgerFor, setLedgerFor] = useState<LeaveBalance | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const { tab, onTabChange } = useUrlTab(isLeaveTab, 'absence', { replace: false });
  const [settleFor, setSettleFor] = useState<LeaveBalance | null>(null);
  const absence = useLeaveAbsence();
  const invalidateAbsence = useInvalidateAbsence();
  const [recordFor, setRecordFor] = useState<AbsenceRequest | null>(null);
  const [suggestedReturn, setSuggestedReturn] = useState<string | null>(null);
  const [travelFor, setTravelFor] = useState<AbsenceRequest | null>(null);
  const leaveTypesQuery = useQuery({
    queryKey: leaveQueryKeys.types(uid),
    queryFn: () => leaveService.getLeaveTypes(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });
  const leaveTypeNames = useMemo(() => {
    const english = i18n.language.startsWith('en');
    return new Map(
      (leaveTypesQuery.data ?? []).map((type) => [type.id, (english && type.name_en) || type.name_ar]),
    );
  }, [leaveTypesQuery.data, i18n.language]);
  // بحث الترويسة يصفّي المندوبين في تبويب الغياب أيضاً (البطاقات تبقى أرقام التشغيل كله).
  const absenceSearch = search.trim().toLowerCase();
  const matchesSearch = (name: string) => !absenceSearch || name.toLowerCase().includes(absenceSearch);
  const visibleAbsence = absence.requests.filter((request) => matchesSearch(request.employee_name));
  const visibleFollowUps = absence.followUps.filter((item) => matchesSearch(item.request.employee_name));
  // إجازة اعتُمدت بعد انتهائها (مرضية تُدخل بعد رجوع المندوب) كانت ستظهر «متأخراً»
  // فوراً بتنبيه عاجل: نسأل عن المباشرة مباشرة، مقترحين موعد العودة المتوقع.
  const handleApproved = (row: LeaveRequestRow) => {
    if (row.end_date >= absence.today) return;
    setSuggestedReturn(expectedReturnDate(row.end_date));
    setRecordFor(absenceFromRequest(row));
  };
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

  if (authLoading) {
    return <SkeletonPage label={t('loading')} />;
  }

  if (!permissions.can_view) {
    return <PageAccessDeniedState message={t('leaveAccessDenied')} />;
  }

  function renderAbsenceTab() {
    return (
      <TabsContent value="absence" className="flex flex-col gap-4">
        <AbsenceOverview
          summary={absence.summary}
          followUps={visibleFollowUps}
          hintsByRequest={absence.hintsByRequest}
          activeRiders={absence.activeRiders}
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
      <TabsContent value="balances" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <SummaryMetricCard
            icon={Wallet}
            label={t('leaveSettledTotal')}
            value={formatDays(totals.settled)}
            description={t('leaveSettledHint')}
            tone="primary"
          />
          <SummaryMetricCard
            icon={Hourglass}
            label={t('leavePendingTotal')}
            value={formatDays(totals.pending)}
            description={t('leavePendingHint')}
            tone="warning"
          />
          <SummaryMetricCard
            icon={CalendarCheck}
            label={t('leaveAvailableRequest')}
            value={formatDays(totals.available)}
            description={t('leaveAvailableHint')}
            tone="success"
          />
        </div>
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
    <div className="flex flex-col gap-4 w-full max-w-[1400px]" dir={isRTL ? 'rtl' : 'ltr'}>
      <LeavePageHeader
        policy={policy}
        search={search}
        setSearch={setSearch}
        permissions={permissions}
        loading={loading}
        error={error}
        setRequestOpen={setRequestOpen}
        setImportOpen={setImportOpen}
        handleExport={handleExport}
      />

      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList>
          <TabsTrigger value="absence">{t('leaveAbsenceTab')}</TabsTrigger>
          <TabsTrigger value="requests">{t('leaveRequestsTab')}</TabsTrigger>
          <TabsTrigger value="balances">{t('leaveBalancesTab')}</TabsTrigger>
        </TabsList>

        {renderAbsenceTab()}

        {renderRequestsTab()}

        {renderBalancesTab()}
      </Tabs>

      <LeavePageLedger ledgerFor={ledgerFor} setLedgerFor={setLedgerFor} />

      <RecordReturnDialog
        request={recordFor}
        hintDate={recordFor ? absence.hintsByRequest.get(recordFor.id) ?? null : null}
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

function LeavePageHeader({
  policy,
  search,
  setSearch,
  permissions,
  loading,
  error,
  setRequestOpen,
  setImportOpen,
  handleExport,
}: Readonly<
  Pick<
    ReturnType<typeof useLeaveBalances>,
    'policy' | 'search' | 'setSearch' | 'permissions' | 'loading' | 'error'
  > & {
    setRequestOpen: (value: boolean) => void;
    setImportOpen: (value: boolean) => void;
    handleExport: () => Promise<void>;
  }
>) {
  const { t } = useTranslation();
  function renderLeavePageActions() {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative w-[260px] min-w-[200px]">
          <Search
            size={14}
            className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <Input
            aria-label={t('leaveSearchLabel')}
            placeholder={t('leaveSearchPlaceholder')}
            className={`h-9 ps-8 text-xs ${search.trim() ? 'pe-[3.5rem]' : 'pe-3'}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search.trim() ? (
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

        {permissions.can_edit && (
          <>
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportOpen(true)}
              className="gap-2 h-9"
              size="sm"
            >
              <UploadCloud size={16} />
              {t('leaveOpeningBalances')}
            </Button>
          </>
        )}

        <FileActionsMenu onExport={handleExport} labels={{ export: t('leaveExportBalances') }} />
      </div>
    );
  }

  function renderLeavePageHeading() {
    return (
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
          <CalendarDays size={20} />
        </div>
        <div>
          <h1 className="page-title">{t('leaveTitle')}</h1>
          <p className="page-subtitle">{t('leaveTravelSubtitle')}</p>
          <p className="page-subtitle">
            {policy
              ? t('leavePolicySummary', {
                  before: formatDays(policy.days_before_threshold),
                  after: formatDays(policy.days_after_threshold),
                  years: policy.seniority_threshold_years,
                })
              : t('leavePolicyDefault')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <nav className="page-breadcrumb">
          <span>{t('leaveHome')}</span>
          <span className="page-breadcrumb-sep">/</span>
          <span>{t('leaveTitle')}</span>
        </nav>
        {renderLeavePageHeading()}
      </div>

      {renderLeavePageActions()}
    </div>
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
