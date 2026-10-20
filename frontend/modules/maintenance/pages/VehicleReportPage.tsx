import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { logError } from '@shared/lib/logger';
import { useState } from 'react';
import { Car, Wrench, Fuel, Route, TrendingUp, AlertTriangle, Search, Activity } from 'lucide-react';
import { SummaryMetricCard, type SummaryMetricTone } from '@shared/components/SummaryMetricCard';
import { formatCurrency, formatStandardDateTime, ARABIC_LOCALE } from '@shared/lib/formatters';
import { Input } from '@shared/components/ui/input';
import { Skeleton } from '@shared/components/ui/skeleton';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import {
  useVehicleReport,
  useVehicleReportFilters,
  useSortedVehicles,
  useVehicleReportKPIs,
  type SortKey,
} from '@modules/maintenance/hooks/useVehicleReport';
import type { VehicleReportFilters, VehicleReportRow } from '@services/vehicleReportService';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import { escapeHtml } from '@shared/lib/security';
import { printHtmlDocument } from '@shared/lib/printing';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { buildCompanyHeaderHtml, buildCompanyFooterHtml } from '@shared/lib/documentBranding';
import { PageLoadingState, PageAccessDeniedState } from '@shared/components/PageAccessState';
import { DateRangeField } from '@shared/components/DateRangeField';
import { VehicleReportHeader } from '@modules/maintenance/components/VehicleReportSections';
import { STATUS_LABELS, VehicleCard } from '@modules/maintenance/components/VehicleReportCard';

/* ─────────────── Main Page ─────────────── */
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'maintenance_cost', label: 'pageUiHighestMaintenanceCost' },
  { value: 'maintenance_count', label: 'pageUiMostMaintenance' },
  { value: 'fuel_cost', label: 'pageUiHighestFuelCost' },
  { value: 'km', label: 'pageUiHighestDistance' },
  { value: 'plate', label: 'pageUiPlateNumber' },
];

const VehicleReportPage = () => {
  const { t: tr, i18n } = useTranslation();
  const { authLoading } = useAuthQueryGate();
  const { permissions, loading: permsLoading } = usePermissions('maintenance');
  const { branding } = useCompanyBranding();

  const {
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    vehicleType,
    setVehicleType,
    status,
    setStatus,
    search,
    setSearch,
    sortKey,
    setSortKey,
    expandedId,
    toggleExpand,
    filters,
  } = useVehicleReportFilters();

  const query = useVehicleReport(filters);
  const kpis = useVehicleReportKPIs(query.data);
  const sorted = useSortedVehicles(query.data, search, sortKey);

  const [showFilters, setShowFilters] = useState(false);

  const { value: alertDocsValue, tone: alertDocsTone } = documentAlertSummary(kpis, tr);

  const renderList = () => {
    if (query.isLoading) {
      return (
        <div className="space-y-3">
          {['loading-1', 'loading-2', 'loading-3', 'loading-4'].map((key) => (
            <Skeleton key={key} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      );
    }
    if (sorted.length === 0 && !query.isError) {
      return (
        <div className="py-16 text-center bg-card border border-border/60 rounded-lg">
          <div className="mx-auto w-14 h-14 rounded-xl bg-muted flex items-center justify-center mb-4">
            <Activity className="text-muted-foreground" size={28} />
          </div>
          <h3 className="text-sm font-semibold mb-1">{tr('pageUiNoVehicles')}</h3>
          <p className="text-xs text-muted-foreground">{tr('pageUiTryFilters')}</p>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {sorted.map((v) => (
          <VehicleCard
            key={v.id}
            v={v}
            expanded={expandedId === v.id}
            onToggle={() => toggleExpand(v.id)}
          />
        ))}
      </div>
    );
  };

  // eslint-disable-next-line sonarjs/cognitive-complexity
  const exportToExcel = async () => {
    try {
      const rows: Record<string, unknown>[] = [];
      for (const v of sorted) {
        if (v.maintenance_logs.length === 0) {
          rows.push({
            'رقم اللوحة': v.plate_number,
            النوع: v.type === 'motorcycle' ? 'دباب' : 'سيارة',
            الماركة: v.brand ?? '',
            الموديل: v.model ?? '',
            الحالة: i18n.getFixedT('ar')(STATUS_LABELS[v.status]?.label ?? v.status),
            'السائق الحالي': v.current_rider ?? '',
            'تاريخ الصيانة': '',
            'نوع الصيانة': '',
            'تكلفة الصيانة': 0,
            'إجمالي الكيلومترات': v.total_km,
            'تكلفة الوقود': v.total_fuel_cost,
            'إجمالي تكلفة الصيانة': v.total_maintenance_cost,
          });
        } else {
          for (const log of v.maintenance_logs) {
            rows.push({
              'رقم اللوحة': v.plate_number,
              النوع: v.type === 'motorcycle' ? 'دباب' : 'سيارة',
              الماركة: v.brand ?? '',
              الموديل: v.model ?? '',
              الحالة: i18n.getFixedT('ar')(STATUS_LABELS[v.status]?.label ?? v.status),
              'السائق الحالي': v.current_rider ?? '',
              'تاريخ الصيانة': log.maintenance_date
                ? new Date(log.maintenance_date).toLocaleDateString(ARABIC_LOCALE)
                : '',
              'نوع الصيانة': log.type,
              'تكلفة الصيانة': log.total_cost,
              'إجمالي الكيلومترات': v.total_km,
              'تكلفة الوقود': v.total_fuel_cost,
              'إجمالي تكلفة الصيانة': v.total_maintenance_cost,
            });
          }
        }
      }
      await downloadJsonWorkbook(rows, {
        sheetName: 'تقرير المركبات',
        fileName: 'vehicle_report.xlsx',
      });
    } catch (e) {
      console.error(e);
    }
  };

  const generateDocsRow = (v: VehicleReportRow) => {
    if (!v.insurance_expiry && !v.registration_expiry && !v.authorization_expiry) return '';
    let html = '<div class="docs-row">';
    if (v.insurance_expiry) html += `<span>تأمين: ${escapeHtml(v.insurance_expiry)}</span>`;
    if (v.registration_expiry) html += `<span>تسجيل: ${escapeHtml(v.registration_expiry)}</span>`;
    if (v.authorization_expiry) html += `<span>تفويض: ${escapeHtml(v.authorization_expiry)}</span>`;
    html += '</div>';
    return html;
  };

  const generateRowHtml = (v: VehicleReportRow) => {
    const statusLabel = escapeHtml(i18n.getFixedT('ar')(STATUS_LABELS[v.status]?.label ?? v.status));
    const logsHtml =
      v.maintenance_logs.length === 0
        ? '<tr><td colspan="4" style="text-align:center;color:#061735;">لا توجد صيانات</td></tr>'
        : v.maintenance_logs
            .map(
              (l) => `
        <tr>
          <td>${l.maintenance_date ? escapeHtml(new Date(l.maintenance_date).toLocaleDateString(ARABIC_LOCALE)) : ''}</td>
          <td>${escapeHtml(l.type)}</td>
          <td>${l.parts.map((p) => `${escapeHtml(p.name_ar)} ×${p.quantity_used}`).join('، ') || '—'}</td>
          <td>${formatCurrency(l.total_cost)}</td>
        </tr>`,
            )
            .join('');

    return `
      <div class="vehicle-block">
        <div class="vehicle-header">
          <div>
            <strong style="font-size:15px;" dir="ltr">${escapeHtml(v.plate_number)}</strong>
            ${v.brand ? ` — ${escapeHtml(v.brand)} ${escapeHtml(v.model ?? '')}` : ''}
            <span style="margin-right:8px;font-size:11px;color:#061735;">(${statusLabel})</span>
          </div>
          ${v.current_rider ? `<div style="font-size:12px;color:#475569;">السائق: ${escapeHtml(v.current_rider)}</div>` : ''}
        </div>
        <div class="stats-row">
          <span>صيانة: <strong>${formatCurrency(v.total_maintenance_cost)}</strong></span>
          ${v.total_km > 0 ? `<span>كيلومترات: <strong>${v.total_km.toLocaleString('en-US')} كم</strong></span>` : ''}
          ${v.total_fuel_cost > 0 ? `<span>وقود: <strong>${formatCurrency(v.total_fuel_cost)}</strong></span>` : ''}
          <span>إجمالي التشغيل: <strong>${formatCurrency(v.total_maintenance_cost + v.total_fuel_cost)}</strong></span>
        </div>
        ${generateDocsRow(v)}
        <table>
          <thead><tr><th>التاريخ</th><th>نوع الصيانة</th><th>القطع</th><th>التكلفة</th></tr></thead>
          <tbody>${logsHtml}</tbody>
        </table>
      </div>`;
  };

  const printReport = () => {
    const rowsHtml = sorted.map(generateRowHtml).join('');
    const maintenanceCost = sorted.reduce((s, v) => s + v.total_maintenance_cost, 0);
    const fuelCost = sorted.reduce((s, v) => s + v.total_fuel_cost, 0);
    const totalKm = sorted.reduce((s, v) => s + v.total_km, 0);
    const totalCost = maintenanceCost + fuelCost;

    const css = `
    @import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
    body { font-family: 'Tajawal', 'IBM Plex Sans Arabic', sans-serif; padding: 20px; color: #061735; background:#fff; margin:0; }
    .company { text-align:center; font-size:22px; font-weight:bold; margin-bottom:4px; }
    h1 { text-align:center; font-size:17px; margin:0 0 4px; }
    .meta { text-align:center; font-size:12px; color:#061735; margin-bottom:20px; }
    .summary { background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px; margin-bottom:20px; display:flex; gap:20px; flex-wrap:wrap; font-size:13px; }
    .vehicle-block { margin-bottom:24px; page-break-inside:avoid; }
    .vehicle-header { font-size:14px; background:#1e293b; color:#fff; padding:8px 12px; border-radius:6px 6px 0 0; }
    .stats-row { background:#f1f5f9; padding:6px 12px; font-size:12px; color:#334155; display:flex; gap:16px; flex-wrap:wrap; border:1px solid #e2e8f0; border-top:none; }
    .docs-row { background:#fefce8; padding:5px 12px; font-size:12px; color:#7a4900; display:flex; gap:12px; border:1px solid #fef08a; border-top:none; }
    table { width:100%; border-collapse:collapse; font-size:12px; margin-top:0; }
    th,td { border:1px solid #cbd5e1; padding:6px 8px; }
    th { background:#f8fafc; font-weight:bold; color:#334155; }
    tr:nth-child(even) { background:#f8fafc; }
    .total { text-align:end; font-size:14px; font-weight:bold; margin-top:16px; }
    @media print { body{padding:0;} .vehicle-block{page-break-inside:avoid;} }
`;

    const bodyHtml = `
  ${buildCompanyHeaderHtml(branding)}
  <h1>تقرير المركبات الشامل</h1>
  <div class="meta">
    تاريخ الاستخراج: ${formatStandardDateTime()}
    ${fromDate || toDate ? ` | الفترة: من ${escapeHtml(fromDate || 'البداية')} إلى ${escapeHtml(toDate || 'النهاية')}` : ''}
  </div>
  <div class="summary">
    <span>إجمالي المركبات: <strong>${sorted.length}</strong></span>
    <span>إجمالي تكاليف الصيانة: <strong>${formatCurrency(maintenanceCost)}</strong></span>
    <span>إجمالي تكاليف الوقود: <strong>${formatCurrency(fuelCost)}</strong></span>
    <span>إجمالي الكيلومترات: <strong>${totalKm.toLocaleString('en-US')} كم</strong></span>
    <span>إجمالي التكاليف التشغيلية: <strong>${formatCurrency(totalCost)}</strong></span>
  </div>
  ${rowsHtml}
  <div class="total">إجمالي التكاليف التشغيلية لجميع المركبات: ${formatCurrency(totalCost)}</div>
  ${buildCompanyFooterHtml(branding)}
`;

    printHtmlDocument({
      title: tr('pageUiFullVehicleReport'),
      css,
      bodyHtml,
      printDelayMs: 600,
    });
  };

  if (authLoading || permsLoading) return <PageLoadingState />;
  if (!permissions.can_view) return <PageAccessDeniedState message={tr('pageUiReportDenied')} />;

  function renderVehicleReportContent() {
    return (
      <div className="flex flex-col gap-5 w-full max-w-[1600px]" dir={i18n.dir()}>
        <VehicleReportHeader
          showFilters={showFilters}
          setShowFilters={setShowFilters}
          exportToExcel={exportToExcel}
          printReport={printReport}
          exportDisabled={query.isLoading || sorted.length === 0}
        />

        {/* Filters panel */}
        {showFilters && renderReportFilters()}

        {/* KPI Cards */}
        {query.isLoading ? renderReportLoadingMetrics() : renderReportMetrics()}

        {/* Search + count */}
        {renderReportSearchToolbar()}

        {/* Error */}
        {query.isError && renderReportError()}

        {/* Vehicle list */}
        {renderList()}
      </div>
    );
  }

  function renderReportError() {
    return (
      <QueryErrorRetry
        error={query.error}
        isFetching={query.isFetching}
        onRetry={() => query.refetch().catch((error) => logError('Vehicle report refresh', error))}
        title={tr('pageUiVehicleLoadError')}
        hint={tr('pageUiInternetHint')}
      />
    );
  }

  function renderReportLoadingMetrics() {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {['vehicles', 'motorcycles', 'cars', 'maintenance', 'fuel', 'documents'].map((key) => (
          <Skeleton key={key} className="h-20 rounded-lg" />
        ))}
      </div>
    );
  }

  function renderReportSearchToolbar() {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search
            className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            size={15}
          />
          <Input
            placeholder={tr('pageUiVehicleSearch')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ps-9 h-9 rounded-xl bg-card border-border/60 text-sm"
          />
        </div>
        {!query.isLoading && (
          <span className="text-xs text-muted-foreground">
            {sorted.length} {tr('pageUiVehicleUnit')}
          </span>
        )}
        {!showFilters && (
          <div className="flex items-center gap-2 ms-auto">
            <span className="text-xs text-muted-foreground shrink-0">{tr('pageUiSortLabel')}</span>
            {renderCompactReportSort()}
          </div>
        )}
      </div>
    );
  }

  function renderCompactReportSort() {
    return (
      <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
        <SelectTrigger className="h-9 w-44 text-xs rounded-xl">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {tr(o.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  function renderReportMetrics() {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <SummaryMetricCard
          icon={Car}
          label={tr('pageUiTotalVehicles')}
          value={kpis.totalVehicles}
          description={tr('pageUiVehicleCounts', {
            active: kpis.activeCount,
            motorcycles: kpis.motorcycleCount,
            cars: kpis.carCount,
          })}
        />
        <SummaryMetricCard
          icon={Wrench}
          label={tr('pageUiMaintenanceCosts')}
          value={formatCurrency(kpis.totalMaintenanceCost, tr('pageUiSar'))}
          description={
            kpis.highestMaintVehicle
              ? tr('pageUiHighestVehicle', { plate: kpis.highestMaintVehicle.plate_number })
              : undefined
          }
          tone="neutral"
        />
        <SummaryMetricCard
          icon={Fuel}
          label={tr('pageUiFuelCosts')}
          value={formatCurrency(kpis.totalFuelCost, tr('pageUiSar'))}
          tone="neutral"
        />
        <SummaryMetricCard
          icon={Route}
          label={tr('pageUiTotalDistance')}
          value={tr('pageUiDistanceValue', { distance: kpis.totalKm.toLocaleString('en-US') })}
          tone="neutral"
        />
        <SummaryMetricCard
          icon={TrendingUp}
          label={tr('pageUiOperatingTotal')}
          value={formatCurrency(kpis.totalOperatingCost, tr('pageUiSar'))}
          description={
            kpis.totalVehicles > 0
              ? tr('pageUiAverageVehicleCost', {
                  amount: formatCurrency(kpis.avgCostPerVehicle, tr('pageUiSar')),
                })
              : undefined
          }
        />
        <SummaryMetricCard
          icon={AlertTriangle}
          label={tr('pageUiDocumentAlerts')}
          value={alertDocsValue}
          description={
            kpis.expiringDocs > 0
              ? tr('pageUiDocumentsExpire30Days', { number: kpis.expiringDocs })
              : undefined
          }
          tone={alertDocsTone}
        />
      </div>
    );
  }

  function renderReportFilters() {
    function renderReportFilterFields() {
      function renderReportSort() {
        return (
          <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
            <SelectTrigger
              id="filter-sort"
              aria-label={tr('pageUiSortBy')}
              className="h-9 text-xs rounded-xl"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {tr(o.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }

      function renderReportStatus() {
        return (
          <Select
            value={status}
            onValueChange={(value) =>
              setStatus(value as NonNullable<VehicleReportFilters['status']>)
            }
          >
            <SelectTrigger
              id="filter-status"
              aria-label={tr('pageUiStatus')}
              className="h-9 text-xs rounded-xl"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('pageUiAll')}</SelectItem>
              {Object.entries(STATUS_LABELS).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {tr(v.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }

      function renderReportVehicleType() {
        return (
          <Select
            value={vehicleType}
            onValueChange={(v) => setVehicleType(v as 'all' | 'motorcycle' | 'car')}
          >
            <SelectTrigger
              id="filter-type"
              aria-label={tr('pageUiVehicleType')}
              className="h-9 text-xs rounded-xl"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('pageUiAll')}</SelectItem>
              <SelectItem value="motorcycle">{tr('pageUiMotorcycle')}</SelectItem>
              <SelectItem value="car">{tr('pageUiCar')}</SelectItem>
            </SelectContent>
          </Select>
        );
      }

      return (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="col-span-2">
            <span className="text-xs text-muted-foreground mb-1 block">{tr('pageUiPeriod')}</span>
            <DateRangeField
              from={fromDate}
              to={toDate}
              onChange={({ from, to }) => {
                setFromDate(from);
                setToDate(to);
              }}
            />
          </div>
          <div>
            <label id="filter-type-label" htmlFor="filter-type" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiVehicleType')}
            </label>
            {renderReportVehicleType()}
          </div>
          <div>
            <label id="filter-status-label" htmlFor="filter-status" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiStatus')}
            </label>
            {renderReportStatus()}
          </div>
          <div>
            <label id="filter-sort-label" htmlFor="filter-sort" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiSortBy')}
            </label>
            {renderReportSort()}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-card border border-border/60 rounded-lg p-4 shadow-sm">
        {renderReportFilterFields()}
      </div>
    );
  }

  return renderVehicleReportContent();
};

export default VehicleReportPage;

function documentAlertSummary(
  kpis: Pick<ReturnType<typeof useVehicleReportKPIs>, 'expiredDocs' | 'expiringDocs'>,
  translate: TFunction,
): { value: string; tone: SummaryMetricTone } {
  if (kpis.expiredDocs > 0)
    return {
      value: translate('pageUiExpiredDocuments', { number: kpis.expiredDocs }),
      tone: 'destructive',
    };
  if (kpis.expiringDocs > 0)
    return {
      value: translate('pageUiExpiringDocuments', { number: kpis.expiringDocs }),
      tone: 'warning',
    };
  return { value: translate('pageUiNoAlerts'), tone: 'success' };
}
