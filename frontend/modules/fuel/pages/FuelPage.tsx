import React, { useState } from 'react';
import { Loader2, UploadCloud } from 'lucide-react';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { exportFuelToExcel } from '@modules/fuel/lib/fuelExcelExport';
import { downloadFuelMetricTemplate } from '@modules/fuel/lib/fuelSpreadsheetImport';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { useFuelPage } from '@modules/fuel/hooks/useFuelPage';
import { FuelPageHeader } from '@modules/fuel/components/FuelPageHeader';
import { FuelFiltersToolbar, FuelPlatformTabs } from '@modules/fuel/components/FuelFilters';
import { FuelMonthlyStats } from '@modules/fuel/components/FuelStats';
import { FuelMetricTable } from '@modules/fuel/components/FuelMetricTable';
import { FuelImportDialog } from '@modules/fuel/components/FuelImportDialog';
import { Card, CardContent } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { PageAccessDeniedState } from '@shared/components/PageAccessState';
import { buildFuelPrintDocument, FUEL_PRINT_CSS } from '@modules/fuel/lib/fuelPrint';
import { printHtmlDocument } from '@shared/lib/printing';

type PageTab = 'summary' | 'fuel' | 'km';

const PAGE_TABS: { key: PageTab; labelKey: string }[] = [
  { key: 'summary', labelKey: 'summary' },
  { key: 'fuel', labelKey: 'gasoline' },
  { key: 'km', labelKey: 'kilometers' },
];

function FuelPageTabs({ pageTab, setPageTab }: Readonly<{ pageTab: PageTab; setPageTab: (v: PageTab) => void }>) {
  const { t: translate } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2 items-center">
      {PAGE_TABS.map((t) => (
        <Button variant="ghost"
          key={t.key}
          type="button"
          onClick={() => setPageTab(t.key)}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${pageTab === t.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border hover:bg-muted/50'}`}
        >
          {translate(t.labelKey)}
        </Button>
      ))}
    </div>
  );
}

/* ─── Mega Spreadsheet Table ──────────────────────────────────────── */
function MegaSpreadsheetTable({
  monthly,
  daily,
  dailyOrderRows,
  monthYear,
}: Readonly<{
  monthly: MonthlyRow[];
  daily: DailyRow[];
  dailyOrderRows: { employee_id: string; date: string; orders_count: number }[];
  monthYear: string;
}>) {
  const [year, month] = monthYear.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  // Group daily records by employee -> day
  const dailyDataByEmpDay: Record<string, Record<number, { km: number; fuel: number }>> = {};
  daily.forEach((r) => {
    const d = new Date(`${r.date}T12:00:00`).getDate();
    if (!dailyDataByEmpDay[r.employee_id]) dailyDataByEmpDay[r.employee_id] = {};
    const existing = dailyDataByEmpDay[r.employee_id][d] || { km: 0, fuel: 0 };
    dailyDataByEmpDay[r.employee_id][d] = {
      km: existing.km + r.km_total,
      fuel: existing.fuel + r.fuel_cost,
    };
  });

  // Group orders by employee -> day
  const ordersByEmpDay: Record<string, Record<number, number>> = {};
  dailyOrderRows.forEach((r) => {
    const d = new Date(`${r.date}T12:00:00`).getDate();
    if (!ordersByEmpDay[r.employee_id]) ordersByEmpDay[r.employee_id] = {};
    ordersByEmpDay[r.employee_id][d] = (ordersByEmpDay[r.employee_id][d] || 0) + Number(r.orders_count);
  });

  if (monthly.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground text-sm">
        لا توجد بيانات لهذا الشهر
      </div>
    );
  }

  return (
    <div className="overflow-x-auto relative scrollbar-thin pb-4">
      <table className="dense-grid-table w-full" style={{ minWidth: `${daysInMonth * 120 + 200}px` }}>
        <thead className="sticky top-0 z-30">
          <tr className="bg-muted border-b border-border/40">
            <th rowSpan={2} className="ta-th text-start font-medium sticky right-0 bg-muted z-30 min-w-[150px] border-l-2 border-border/50">
              المندوب
            </th>
            {days.map((d) => (
              <th key={d} colSpan={3} className="text-center py-1.5 border-l-2 border-border/40 font-bold bg-muted">
                اليوم {d}
              </th>
            ))}
            <th colSpan={4} className="text-center py-1.5 border-border/40 font-bold bg-primary/10 text-primary shadow-sm">
              الإجمالي
            </th>
          </tr>
          <tr className="bg-muted border-b-2 border-border/60">
            {days.map((d) => (
              <React.Fragment key={`sub-${d}`}>
                <th className="ta-th px-1 py-1.5 font-medium text-center border-l border-border/20 min-w-[40px] text-orange-600 dark:text-orange-400">بنزين</th>
                <th className="ta-th px-1 py-1.5 font-medium text-center border-l border-border/20 min-w-[40px] text-info">طلبات</th>
                <th className="ta-th px-1 py-1.5 font-medium text-center border-l-2 border-border/40 min-w-[40px] text-foreground">كم</th>
              </React.Fragment>
            ))}
            {/* Totals */}
            <th className="ta-th px-1 py-1.5 font-bold text-center border-l border-primary/20 bg-primary/5 min-w-[50px] text-primary">بنزين</th>
            <th className="ta-th px-1 py-1.5 font-bold text-center border-l border-primary/20 bg-primary/5 min-w-[50px] text-primary">طلبات</th>
            <th className="ta-th px-1 py-1.5 font-bold text-center border-l border-primary/20 bg-primary/5 min-w-[50px] text-primary">كم</th>
            <th className="ta-th px-1 py-1.5 font-bold text-center bg-primary/5 min-w-[95px] text-primary" title="معدل استهلاك المندوب: تكلفة البنزين لكل طلب (بنزين ÷ طلبات)">
              معدل الاستهلاك
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/30">
          {monthly.map((row, idx) => {
            const costPerOrder = row.orders_count > 0 ? row.fuel_cost / row.orders_count : 0;
            return (
              <tr key={row.employee_id} className={`hover:bg-muted/30 transition-colors ${idx % 2 === 1 ? 'bg-muted/10' : ''}`}>
                <td className={`ta-td font-semibold sticky right-0 border-l-2 border-border/50 z-10 whitespace-nowrap ${idx % 2 === 1 ? 'bg-muted/10 backdrop-blur-sm' : 'bg-card'}`}>
                  {row.employee_name}
                </td>
                {days.map((d) => {
                  const fuel = dailyDataByEmpDay[row.employee_id]?.[d]?.fuel || 0;
                  const orders = ordersByEmpDay[row.employee_id]?.[d] || 0;
                  const km = dailyDataByEmpDay[row.employee_id]?.[d]?.km || 0;
                  const isWeekend = new Date(year, month - 1, d).getDay() === 5 || new Date(year, month - 1, d).getDay() === 6;
                  const bgClass = isWeekend ? 'bg-muted/30' : '';
                  return (
                    <React.Fragment key={d}>
                      <td className={`ta-td text-center border-l border-border/20 font-mono ${bgClass}`}>
                        {fuel > 0 ? <span className="font-medium text-orange-600 dark:text-orange-400">{fuel}</span> : <span className="text-muted-foreground/30">·</span>}
                      </td>
                      <td className={`ta-td text-center border-l border-border/20 font-mono ${bgClass}`}>
                        {orders > 0 ? <span className="font-medium text-info">{orders}</span> : <span className="text-muted-foreground/30">·</span>}
                      </td>
                      <td className={`ta-td text-center border-l-2 border-border/40 font-mono ${bgClass}`}>
                        {km > 0 ? <span className="font-medium text-foreground">{km}</span> : <span className="text-muted-foreground/30">·</span>}
                      </td>
                    </React.Fragment>
                  );
                })}
                {/* Row Totals */}
                <td className="ta-td text-center border-l border-border/20 font-mono font-bold bg-primary/5 text-primary">{row.fuel_cost.toLocaleString('en-US')}</td>
                <td className="ta-td text-center border-l border-border/20 font-mono font-bold bg-primary/5 text-primary">{row.orders_count.toLocaleString('en-US')}</td>
                <td className="ta-td text-center border-l border-border/20 font-mono font-bold bg-primary/5 text-primary">{row.km_total.toLocaleString('en-US')}</td>
                <td className="ta-td text-center font-mono font-bold bg-primary/10 text-primary" title={`${costPerOrder.toFixed(2)} ر.س / طلب`}>
                  {costPerOrder > 0 ? `${costPerOrder.toFixed(2)} ر.س` : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="sticky bottom-0 z-30 font-bold">
          <tr className="bg-primary/10 border-t-2 border-primary/40 text-primary shadow-lg">
            <td className="ta-td text-start font-bold sticky right-0 bg-primary/15 backdrop-blur-md z-30 border-l-2 border-primary/50 whitespace-nowrap">
              الإجمالي الكلي
            </td>
            {days.map((d) => {
              let dayFuel = 0;
              let dayOrders = 0;
              let dayKm = 0;
              monthly.forEach((r) => {
                dayFuel += dailyDataByEmpDay[r.employee_id]?.[d]?.fuel || 0;
                dayOrders += ordersByEmpDay[r.employee_id]?.[d] || 0;
                dayKm += dailyDataByEmpDay[r.employee_id]?.[d]?.km || 0;
              });
              const isWeekend = new Date(year, month - 1, d).getDay() === 5 || new Date(year, month - 1, d).getDay() === 6;
              const bgClass = isWeekend ? 'bg-primary/20' : 'bg-primary/10';
              return (
                <React.Fragment key={`tot-${d}`}>
                  <td className={`ta-td text-center border-l border-primary/20 font-mono ${bgClass}`}>
                    {dayFuel > 0 ? <span className="font-bold text-orange-600 dark:text-orange-400">{dayFuel.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/40">·</span>}
                  </td>
                  <td className={`ta-td text-center border-l border-primary/20 font-mono ${bgClass}`}>
                    {dayOrders > 0 ? <span className="font-bold text-info">{dayOrders.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/40">·</span>}
                  </td>
                  <td className={`ta-td text-center border-l-2 border-primary/40 font-mono ${bgClass}`}>
                    {dayKm > 0 ? <span className="font-bold text-foreground">{dayKm.toLocaleString('en-US')}</span> : <span className="text-muted-foreground/40">·</span>}
                  </td>
                </React.Fragment>
              );
            })}
            {/* Grand Totals */}
            {(() => {
              let grandFuel = 0;
              let grandOrders = 0;
              let grandKm = 0;
              monthly.forEach((r) => {
                grandFuel += r.fuel_cost;
                grandOrders += r.orders_count;
                grandKm += r.km_total;
              });
              const grandCostPerOrder = grandOrders > 0 ? grandFuel / grandOrders : 0;
              return (
                <React.Fragment>
                  <td className="ta-td text-center border-l border-primary/30 font-mono font-extrabold bg-primary/20 text-primary">{grandFuel.toLocaleString('en-US')}</td>
                  <td className="ta-td text-center border-l border-primary/30 font-mono font-extrabold bg-primary/20 text-primary">{grandOrders.toLocaleString('en-US')}</td>
                  <td className="ta-td text-center border-l border-primary/30 font-mono font-extrabold bg-primary/20 text-primary">{grandKm.toLocaleString('en-US')}</td>
                  <td className="ta-td text-center font-mono font-extrabold bg-primary/25 text-primary" title={`متوسط استهلاك المناديب: ${grandCostPerOrder.toFixed(2)} ر.س / طلب`}>
                    {grandCostPerOrder > 0 ? `${grandCostPerOrder.toFixed(2)} ر.س` : '—'}
                  </td>
                </React.Fragment>
              );
            })()}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function resolvePageTitle(pageTab: PageTab, t: (k: string) => string): string {
  if (pageTab === 'fuel') return t('fuelConsumptionTitle');
  if (pageTab === 'km') return t('kilometerLogTitle');
  return t('riderConsumptionTitle');
}

function resolvePageSubtitle(pageTab: PageTab, t: (k: string) => string): string {
  if (pageTab === 'fuel') return t('fuelConsumptionSubtitle');
  if (pageTab === 'km') return t('kilometerLogSubtitle');
  return t('riderConsumptionSubtitle');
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
  dailyOrderRows: { employee_id: string; date: string; orders_count: number }[];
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
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }
  if (pageTab === 'summary') {
    return (
      <MegaSpreadsheetTable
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
      employees={ridersForTab as Employee[]}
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
  permissions,
  filteredMonthly,
  filteredDaily,
  dailyOrderRows,
  monthYear,
  search,
  setSearch,
  view,
  setView,
  selectedMonth,
  selectedYear,
  handleExportMonthly,
  handleExportDaily,
  onOpenImportDialog,
  onOpenGpsImport,
}: Readonly<{
  pageTab: PageTab;
  activeMetric: 'km' | 'fuel';
  dayArr: number[];
  ridersForTab: Pick<Employee, 'id' | 'name' | 'vehicle'>[];
  dailyRows: DailyRow[];
  permissions: { can_edit: boolean };
  filteredMonthly: MonthlyRow[];
  filteredDaily: DailyRow[];
  dailyOrderRows: { employee_id: string; date: string; orders_count: number }[];
  monthYear: string;
  search: string;
  setSearch: (v: string) => void;
  view: 'monthly' | 'daily' | 'spreadsheet';
  setView: (v: 'monthly' | 'daily' | 'spreadsheet') => void;
  selectedMonth: string;
  selectedYear: string;
  handleExportMonthly: () => void;
  handleExportDaily: () => void;
  onOpenImportDialog: () => void;
  onOpenGpsImport: () => void;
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
      toast.success('تم تصدير ملف Excel بنجاح');
    } catch (error) {
      logError('[FuelPage] exportExcel error', error, { level: 'error' });
      toast.error('حدث خطأ أثناء تصدير ملف Excel');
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

  const showImport = pageTab !== 'summary' && permissions.can_edit;
  const importLabel = activeMetric === 'km' ? 'رفع ملف الكيلومترات' : 'رفع ملف البنزين';

  return (
    <FuelPageHeader
      title={resolvePageTitle(pageTab, t)}
      subtitle={resolvePageSubtitle(pageTab, t)}
      view={view}
      onViewChange={setView}
      selectedMonth={selectedMonth}
      selectedYear={selectedYear}
      toolbarEnd={
        <div className="flex items-center gap-2">
          <FuelFiltersToolbar
            search={search}
            setSearch={setSearch}
            view={view}
            handleExportMonthly={handleExportMonthly}
            handleExportDaily={handleExportDaily}
            onOpenImport={onOpenGpsImport}
            monthlyRows={filteredMonthly}
          />
          {/*
            Import is deliberately NOT wired through `onImportFile`: that prop opens the
            menu's own hidden <input> and hands back a File, which this page has nowhere to
            put — the upload has to run through FuelImportDialog for plate/name resolution
            and the review step. Binding it to the dialog opener discarded the file the user
            had just picked and re-asked for it, which read as "the km upload is broken".
            One item, one path: it opens the dialog and the dialog takes the file.
          */}
          <FileActionsMenu
            onExport={handleExportExcel}
            onPrint={handlePrintFullReport}
            onDownloadTemplate={pageTab !== 'summary' ? () => downloadFuelMetricTemplate(dayArr, activeMetric, ridersForTab, dailyRows) : undefined}
            labels={{
              export: 'تصدير Excel',
              print: 'طباعة التقرير الكامل',
              template: 'تحميل قالب الاستيراد',
            }}
            extraMenuItems={
              showImport ? (
                <DropdownMenuItem onClick={onOpenImportDialog} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                  <UploadCloud size={14} className="text-muted-foreground shrink-0" />
                  <span>{importLabel}</span>
                </DropdownMenuItem>
              ) : null
            }
          />
        </div>
      }
    />
  );
}

/* ─── Main Page ──────────────────────────────────────────────── */
export default function FuelPage() {
  const { isRTL } = useLanguage();
  const { authLoading } = useAuthQueryGate();
  const page = useFuelPage();
  const [pageTab, setPageTab] = useState<PageTab>('summary');
  const [importOpen, setImportOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={28} className="animate-spin text-primary" />
      </div>
    );
  }

  if (!page.permissions.can_view) {
    return <PageAccessDeniedState message="ليس لديك صلاحية الوصول لصفحة استهلاك الوقود" />;
  }

  const {
    view, setView,
    selectedMonth,
    selectedYear,
    search, setSearch,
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
    handleExportMonthly, handleExportDaily,
    dailyOrderRows,
    saveMetricCell,
    bulkUpsertDailyMileage,
    permissions,
  } = page;

  const [year, month] = monthYear.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const dayArr = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const activeMetric: 'km' | 'fuel' = pageTab === 'km' ? 'km' : 'fuel';

  return (
    <div className="flex flex-col gap-4 w-full max-w-[1600px]" dir={isRTL ? 'rtl' : 'ltr'}>
      <FuelPageTopToolbar
        pageTab={pageTab}
        activeMetric={activeMetric}
        dayArr={dayArr}
        ridersForTab={ridersForTab}
        dailyRows={dailyRows}
        permissions={permissions}
        filteredMonthly={filteredMonthly}
        filteredDaily={filteredDaily}
        dailyOrderRows={dailyOrderRows}
        monthYear={monthYear}
        search={search}
        setSearch={setSearch}
        view={view}
        setView={setView}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        handleExportMonthly={handleExportMonthly}
        handleExportDaily={handleExportDaily}
        onOpenImportDialog={() => setImportOpen(true)}
        onOpenGpsImport={() => page.setShowImport(true)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 pb-2">
        <div className="flex flex-wrap items-center gap-3">
          <FuelPageTabs pageTab={pageTab} setPageTab={setPageTab} />
          {pageTab !== 'summary' && permissions.can_edit && (
            <Button
              type="button"
              onClick={() => setImportOpen(true)}
              className="gap-2 font-bold shadow-sm"
              size="sm"
            >
              <UploadCloud size={16} />
              {activeMetric === 'km' ? 'رفع ملف الكيلومترات' : 'رفع ملف البنزين'}
            </Button>
          )}
        </div>

        {apps.length > 1 && (
          <FuelPlatformTabs
            platformTab={platformTab}
            setPlatformTab={setPlatformTab}
            apps={apps}
          />
        )}
      </div>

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
            search={search}
            canEdit={permissions.can_edit}
            saveMetricCell={saveMetricCell}
          />
        </CardContent>
      </Card>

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
        onImported={() => page.refetch()}
      />
    </div>
  );
}
