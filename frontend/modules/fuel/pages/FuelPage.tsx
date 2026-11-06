import { useEffect, useRef, useState } from 'react';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { isLikelyStaleChunkReason } from '@shared/lib/chunkLoadRecovery';
import { clearFuelFailure, readFuelFailure, recordFuelFailure } from '@modules/fuel/lib/lastImportError';
import { exportFuelToExcel } from '@modules/fuel/lib/fuelExcelExport';
import { downloadFuelMetricTemplate } from '@modules/fuel/lib/fuelSpreadsheetImport';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { useFuelPage } from '@modules/fuel/hooks/useFuelPage';
import { FuelPageHeader } from '@modules/fuel/components/FuelPageHeader';
import { FuelSearchBox, FuelPlatformTabs } from '@modules/fuel/components/FuelFilters';
import { FuelMonthlyStats } from '@modules/fuel/components/FuelStats';
import { FuelSummaryTable } from '@modules/fuel/components/FuelSummaryTable';
import { FuelMetricTable } from '@modules/fuel/components/FuelMetricTable';
import { FuelImportDialog } from '@modules/fuel/components/FuelImportDialog';
import { Card, CardContent } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';
import type { OrderRowLike } from '@modules/fuel/lib/fuelAggregation';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useTranslation } from 'react-i18next';
import i18n from '@app/i18n';
import { useLanguage } from '@app/providers/LanguageContext';
import { PageAccessDeniedState } from '@shared/components/PageAccessState';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { buildFuelPrintDocument, FUEL_PRINT_CSS } from '@modules/fuel/lib/fuelPrint';
import { printHtmlDocument } from '@shared/lib/printing';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { daysInMonth as monthLength } from '@shared/lib/businessMonth';

type PageTab = 'summary' | 'fuel' | 'km';
const isFuelTab = (value: string | null): value is PageTab => value === 'summary' || value === 'fuel' || value === 'km';

const PAGE_TABS: { key: PageTab; labelKey: string }[] = [
  { key: 'summary', labelKey: 'summary' },
  { key: 'fuel', labelKey: 'gasoline' },
  { key: 'km', labelKey: 'kilometers' },
];

const TITLE_KEYS: Record<PageTab, { title: string; subtitle: string }> = {
  summary: { title: 'riderConsumptionTitle', subtitle: 'riderConsumptionSubtitle' },
  fuel: { title: 'fuelConsumptionTitle', subtitle: 'fuelConsumptionSubtitle' },
  km: { title: 'kilometerLogTitle', subtitle: 'kilometerLogSubtitle' },
};

function FuelPageTabs({ pageTab, setPageTab }: Readonly<{ pageTab: PageTab; setPageTab: (v: PageTab) => void }>) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2 items-center">
      {PAGE_TABS.map((tab) => (
        <Button variant="ghost"
          key={tab.key}
          type="button"
          onClick={() => setPageTab(tab.key)}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${pageTab === tab.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border hover:bg-muted/50'}`}
        >
          {t(tab.labelKey)}
        </Button>
      ))}
    </div>
  );
}

function FuelPageCardContent({
  loading,
  pageTab,
  filteredMonthly,
  filteredDaily,
  dailyOrderRows,
  monthYear,
  activeMetric,
  ridersForTab,
  dailyRows,
  year,
  month,
  search,
  canEdit,
  saveMetricCell,
}: Readonly<{
  loading: boolean;
  pageTab: PageTab;
  filteredMonthly: MonthlyRow[];
  filteredDaily: DailyRow[];
  dailyOrderRows: OrderRowLike[];
  monthYear: string;
  activeMetric: 'km' | 'fuel';
  ridersForTab: Pick<Employee, 'id' | 'name' | 'vehicle'>[];
  dailyRows: DailyRow[];
  year: number;
  month: number;
  search: string;
  canEdit: boolean;
  saveMetricCell: (employeeId: string, date: string, metric: 'km' | 'fuel', value: number) => Promise<void>;
}>) {
  if (loading) {
    return <SkeletonPage label={i18n.t('loading')} variant="section" />;
  }
  if (pageTab === 'summary') {
    return (
      <FuelSummaryTable
        monthly={filteredMonthly}
        daily={filteredDaily}
        dailyOrderRows={dailyOrderRows}
        monthYear={monthYear}
      />
    );
  }
  return (
    <FuelMetricTable
      metric={activeMetric}
      employees={ridersForTab}
      dailyRows={dailyRows}
      year={year}
      month={month}
      search={search}
      canEdit={canEdit}
      onSaveCell={saveMetricCell}
    />
  );
}

function FuelPageTopToolbar({
  pageTab,
  activeMetric,
  dayArr,
  ridersForTab,
  dailyRows,
  canEdit,
  filteredMonthly,
  filteredDaily,
  dailyOrderRows,
  monthYear,
  search,
  setSearch,
  selectedMonth,
  selectedYear,
  onOpenImportDialog,
  dataUnavailable,
}: Readonly<{
  pageTab: PageTab;
  activeMetric: 'km' | 'fuel';
  dayArr: number[];
  ridersForTab: Pick<Employee, 'id' | 'name' | 'vehicle'>[];
  dailyRows: DailyRow[];
  canEdit: boolean;
  filteredMonthly: MonthlyRow[];
  filteredDaily: DailyRow[];
  dailyOrderRows: OrderRowLike[];
  monthYear: string;
  search: string;
  setSearch: (v: string) => void;
  selectedMonth: string;
  selectedYear: string;
  onOpenImportDialog: () => void;
  /** Mileage failed to load: exporting/printing/importing would treat the month as zero. */
  dataUnavailable: boolean;
}>) {
  const { t } = useTranslation();

  const handleExportExcel = async () => {
    try {
      await exportFuelToExcel({
        monthYear,
        monthly: filteredMonthly,
        daily: filteredDaily,
        dailyOrderRows,
        riders: ridersForTab,
      });
      clearFuelFailure('export');
      toast.success(t('fuelExportSuccess'));
    } catch (error) {
      logError('[FuelPage] exportExcel error', error, { level: 'error' });
      // مكتبة exceljs تُحمَّل باستيراد ديناميكي. فشل تحميلها — بعد نشر نسخة جديدة
      // عادةً — يُطلق `vite:preloadError` الذي يعيد تحميل الصفحة خلال أجزاء من
      // الثانية، فيومض الـ toast ويختفي قبل أن يُقرأ. لذلك يُكتب السبب في
      // `sessionStorage` أولاً (كتابة متزامنة تتم قبل إفراغ الصفحة) ليُعرض بعد
      // عودة الصفحة، تماماً كما يفعل مسار الاستيراد.
      const staleVersion = isLikelyStaleChunkReason(error);
      recordFuelFailure('export', staleVersion ? t('fuelExportStaleVersion') : getErrorMessage(error), { staleVersion });
      toast.error(t('fuelExportError'), { description: staleVersion ? t('fuelExportStaleVersion') : undefined });
    }
  };

  const handlePrintFullReport = () => {
    const { title, bodyHtml } = buildFuelPrintDocument({
      monthYear,
      monthly: filteredMonthly,
      daily: filteredDaily,
      dailyOrderRows,
      riders: ridersForTab,
    });
    printHtmlDocument({ title, bodyHtml, css: FUEL_PRINT_CSS });
  };

  const showImport = pageTab !== 'summary' && canEdit && !dataUnavailable;
  const metricLabel = t(activeMetric === 'km' ? 'fuelMetricKm' : 'fuelMetricFuel');

  return (
    <FuelPageHeader
      title={t(TITLE_KEYS[pageTab].title)}
      subtitle={t(TITLE_KEYS[pageTab].subtitle)}
      selectedMonth={selectedMonth}
      selectedYear={selectedYear}
      toolbarEnd={
        <div className="flex items-center gap-2">
          <FuelSearchBox search={search} setSearch={setSearch} />
          <FileActionsMenu
            onExport={handleExportExcel}
            onPrint={handlePrintFullReport}
            onDownloadTemplate={pageTab !== 'summary' ? () => downloadFuelMetricTemplate(dayArr, activeMetric, ridersForTab, dailyRows) : undefined}
            onImportFile={showImport ? onOpenImportDialog : undefined}
            labels={{
              export: t('fuelExportExcel'),
              print: t('fuelPrintFullReport'),
              template: t('fuelDownloadTemplate'),
              import: t('fuelUploadMetricFile', { metric: metricLabel }),
            }}
            hideImport={!showImport}
            disabled={dataUnavailable}
          />
        </div>
      }
    />
  );
}

/* ─── Main Page ──────────────────────────────────────────────── */
export default function FuelPage() {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  const { authLoading } = useAuthQueryGate();
  const page = useFuelPage();
  const { tab: pageTab, onTabChange: setPageTab } = useUrlTab(isFuelTab, 'summary', { replace: false });
  const [importOpen, setImportOpen] = useState(false);
  const reportedExportFailure = useRef(false);

  /**
   * يعرض سبب فشل التصدير الذي سبق إعادة تحميل الصفحة. بلا مهلة انتهاء: الشكوى
   * الأصلية كانت أن الرسالة «تختفي في ثوانٍ»، فلا يجوز أن تختفي هذه من تلقاء
   * نفسها — يُغلقها المستخدم بعد قراءتها.
   */
  useEffect(() => {
    if (reportedExportFailure.current) return;
    const failure = readFuelFailure('export');
    if (!failure) return;
    reportedExportFailure.current = true;
    clearFuelFailure('export');
    toast.error(t('fuelExportFailedEarlier'), { description: failure.message, duration: Infinity });
  }, [t]);

  if (authLoading) {
    return <SkeletonPage label={t('loading')} />;
  }

  if (!page.permissions.can_view) {
    return <PageAccessDeniedState message={t('fuelAccessDenied')} />;
  }

  const {
    selectedMonth,
    selectedYear,
    search, setSearch, filterSearch,
    platformTab, setPlatformTab,
    apps,
    employees,
    ridersForTab,
    assignmentHistory,
    monthYear,
    loading,
    filteredMonthly, filteredDaily,
    dailyRows,
    monthDailyRows,
    totalKm, totalFuel, totalOrders, avgCostPerKm,
    dailyOrderRows,
    saveMetricCell,
    bulkUpsertDailyMileage,
    permissions,
    mileageError,
    mileageFetching,
  } = page;

  const [year, month] = monthYear.split('-').map(Number);
  const dayArr = Array.from({ length: monthLength(monthYear) }, (_, i) => i + 1);
  const activeMetric: 'km' | 'fuel' = pageTab === 'km' ? 'km' : 'fuel';

  return (
    <div className="flex flex-col gap-4 w-full max-w-[1600px]" dir={isRTL ? 'rtl' : 'ltr'}>
      <FuelPageTopToolbar
        pageTab={pageTab}
        activeMetric={activeMetric}
        dayArr={dayArr}
        ridersForTab={ridersForTab}
        dailyRows={dailyRows}
        canEdit={permissions.can_edit}
        filteredMonthly={filteredMonthly}
        filteredDaily={filteredDaily}
        dailyOrderRows={dailyOrderRows}
        monthYear={monthYear}
        search={search}
        setSearch={setSearch}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        onOpenImportDialog={() => setImportOpen(true)}
        dataUnavailable={Boolean(mileageError)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 pb-2">
        <div className="flex flex-wrap items-center gap-3">
          <FuelPageTabs pageTab={pageTab} setPageTab={setPageTab} />
        </div>

        {apps.length > 1 && (
          <FuelPlatformTabs
            platformTab={platformTab}
            setPlatformTab={setPlatformTab}
            apps={apps}
          />
        )}
      </div>

      {mileageError ? (
        <QueryErrorRetry
          error={mileageError}
          onRetry={() => { page.refetch().catch(() => {}); }}
          isFetching={mileageFetching}
          title={t('fuelFetchDataError')}
        />
      ) : (
        <>
          {/* Top Stats: Totals for the month */}
          <FuelMonthlyStats
            totalKm={totalKm}
            totalFuel={totalFuel}
            avgCostPerKm={avgCostPerKm}
            totalOrders={totalOrders}
            pageTab={pageTab}
          />

          <Card className="border-border/60 shadow-sm overflow-hidden">
            <CardContent className="p-0">
              <FuelPageCardContent
                loading={loading}
                pageTab={pageTab}
                filteredMonthly={filteredMonthly}
                filteredDaily={filteredDaily}
                dailyOrderRows={dailyOrderRows}
                monthYear={monthYear}
                activeMetric={activeMetric}
                ridersForTab={ridersForTab}
                dailyRows={dailyRows}
                year={year}
                month={month}
                search={filterSearch}
                canEdit={permissions.can_edit}
                saveMetricCell={saveMetricCell}
              />
            </CardContent>
          </Card>
        </>
      )}

      <FuelImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        metric={activeMetric}
        dayArr={dayArr}
        year={year}
        month={month}
        employees={employees}
        templateEmployees={ridersForTab}
        dailyRows={dailyRows}
        monthDailyRows={monthDailyRows}
        assignmentHistory={assignmentHistory}
        bulkUpsertDailyMileage={bulkUpsertDailyMileage}
        onImported={() => page.refreshAfterImport()}
      />
    </div>
  );
}
