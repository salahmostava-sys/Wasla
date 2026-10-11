import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { logError } from '@shared/lib/logger';
import { useState } from 'react';
import {
  Car,
  Bike,
  Wrench,
  Fuel,
  Route,
  TrendingUp,
  AlertTriangle,
  FileText,
  Search,
  Download,
  Printer,
  ChevronDown,
  ChevronUp,
  User,
  Shield,
  ClipboardList,
  Activity,
  Filter,
  Bell,
} from 'lucide-react';
import { SummaryMetricCard, type SummaryMetricTone } from '@shared/components/SummaryMetricCard';
import { formatCurrency, formatStandardDateTime } from '@shared/lib/formatters';
import { Button } from '@shared/components/ui/button';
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

/* ─────────────── helpers ─────────────── */
const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  active: {
    label: 'pageUiActive',
    color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  inactive: { label: 'pageUiStopped', color: 'bg-slate-100 text-foreground dark:bg-slate-800' },
  maintenance: {
    label: 'pageUiMaintenance',
    color: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  },
  breakdown: {
    label: 'pageUiBroken',
    color: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  },
  rental: {
    label: 'pageUiRental',
    color: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  },
  ended: { label: 'pageUiEnded', color: 'bg-muted text-muted-foreground' },
};

const DOC_LABELS: Record<string, string> = {
  license: 'pageUiLicense',
  insurance: 'pageUiInsurance',
  registration: 'pageUiRegistration',
  authorization: 'pageUiAuthorization',
  other: 'pageUiOther',
};

const TYPE_COLORS: Record<string, string> = {
  'غيار زيت': 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  'صيانة دورية': 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
  إطارات: 'bg-slate-100 text-foreground dark:bg-slate-800',
  بطارية: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300',
  فرامل: 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
  أعطال: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
  أخرى: 'bg-muted text-muted-foreground',
};

function docExpiryStatus(expiry: string | null): 'ok' | 'soon' | 'expired' {
  if (!expiry) return 'ok';
  const today = new Date().toISOString().split('T')[0];
  const soon = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  if (expiry < today) return 'expired';
  if (expiry <= soon) return 'soon';
  return 'ok';
}

function getExpiryBadgeStyle(s: 'ok' | 'soon' | 'expired') {
  if (s === 'expired')
    return 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300';
  if (s === 'soon')
    return 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300';
  return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300';
}

function ExpiryBadge({ date, label }: Readonly<{ date: string | null; label: string }>) {
  const { i18n } = useTranslation();
  if (!date) return null;
  const s = docExpiryStatus(date);
  const cls = getExpiryBadgeStyle(s);
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] border px-1.5 py-0.5 rounded-full font-medium ${cls}`}
    >
      {label}:{' '}
      {new Date(date).toLocaleDateString(i18n.resolvedLanguage === 'en' ? 'en-US' : 'ar-SA', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })}
      {s === 'expired' && <AlertTriangle size={10} aria-hidden />}
      {s === 'soon' && <Bell size={10} aria-hidden />}
    </span>
  );
}

/* ─────────────── Vehicle Card ─────────────── */
function VehicleCard({
  v,
  expanded,
  onToggle,
}: Readonly<{
  v: VehicleReportRow;
  expanded: boolean;
  onToggle: () => void;
}>) {
  const { t: tr } = useTranslation();
  const status = STATUS_LABELS[v.status] ?? {
    label: v.status,
    color: 'bg-muted text-muted-foreground',
  };
  const insStatus = docExpiryStatus(v.insurance_expiry);
  const regStatus = docExpiryStatus(v.registration_expiry);
  const authStatus = docExpiryStatus(v.authorization_expiry);
  const hasDocAlert = insStatus !== 'ok' || regStatus !== 'ok' || authStatus !== 'ok';

  return (
    <div className="bg-card border border-border/60 rounded-2xl overflow-hidden shadow-sm hover:border-border transition-colors">
      {/* Summary row */}
      <Button
        variant="ghost"
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="h-auto w-full whitespace-normal text-start px-5 py-4 flex items-center gap-4 hover:bg-muted/30 transition-colors"
      >
        {/* Vehicle icon */}
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
            v.type === 'motorcycle'
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
              : 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400'
          }`}
        >
          {v.type === 'motorcycle' ? <Bike size={20} /> : <Car size={20} />}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0 text-start">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-base leading-tight" dir="ltr">
              {v.plate_number}
            </span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${status.color}`}>
              {tr(status.label)}
            </span>
            {hasDocAlert && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 flex items-center gap-0.5">
                <AlertTriangle size={9} /> {tr('pageUiDocumentAlert')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground flex-wrap">
            {v.brand && (
              <span>
                {v.brand} {v.model ?? ''} {v.year ? `(${v.year})` : ''}
              </span>
            )}
            {v.current_rider && (
              <span className="flex items-center gap-1">
                <User size={10} /> {v.current_rider}
              </span>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="hidden sm:flex items-center gap-6 shrink-0 text-start">
          <div>
            <p className="text-[10px] text-muted-foreground">{tr('pageUiMaintenance')}</p>
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">
              {formatCurrency(v.total_maintenance_cost, tr('pageUiSar'))}
            </p>
          </div>
          {v.total_km > 0 && (
            <div>
              <p className="text-[10px] text-muted-foreground">{tr('pageUiKm')}</p>
              <p className="text-sm font-bold">{v.total_km.toLocaleString('en-US')}</p>
            </div>
          )}
          {v.total_fuel_cost > 0 && (
            <div>
              <p className="text-[10px] text-muted-foreground">{tr('pageUiFuel')}</p>
              <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
                {formatCurrency(v.total_fuel_cost, tr('pageUiSar'))}
              </p>
            </div>
          )}
        </div>

        <div className="shrink-0 text-muted-foreground ms-1">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </Button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-border/40 bg-muted/10 px-5 py-4 space-y-5">
          {/* Mobile stats */}
          <div className="flex sm:hidden gap-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">{tr('pageUiMaintenance')}</p>
              <p className="font-bold text-rose-600">
                {formatCurrency(v.total_maintenance_cost, tr('pageUiSar'))}
              </p>
            </div>
            {v.total_km > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">{tr('pageUiKm')}</p>
                <p className="font-bold">{v.total_km.toLocaleString('en-US')}</p>
              </div>
            )}
            {v.total_fuel_cost > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">{tr('pageUiFuel')}</p>
                <p className="font-bold text-amber-600">
                  {formatCurrency(v.total_fuel_cost, tr('pageUiSar'))}
                </p>
              </div>
            )}
          </div>

          {/* Documents expiry */}
          {(v.insurance_expiry || v.registration_expiry || v.authorization_expiry) && (
            <div>
              <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <Shield size={12} /> {tr('pageUiDocumentValidity')}
              </p>
              <div className="flex flex-wrap gap-2">
                <ExpiryBadge date={v.insurance_expiry} label={tr('pageUiInsurance')} />
                <ExpiryBadge date={v.registration_expiry} label={tr('pageUiRegistration')} />
                <ExpiryBadge date={v.authorization_expiry} label={tr('pageUiAuthorization')} />
              </div>
            </div>
          )}

          {/* Uploaded docs */}
          {v.documents.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <FileText size={12} /> {tr('pageUiUploadedFiles')}
                {v.documents.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {v.documents.map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.file_path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] px-2.5 py-1 bg-background border border-border/60 rounded-lg hover:border-primary transition-colors text-foreground"
                  >
                    {tr(DOC_LABELS[doc.doc_type] ?? doc.doc_type)}: {doc.title ?? doc.file_name}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Maintenance logs */}
          <div>
            <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
              <Wrench size={12} /> {tr('pageUiMaintenanceHistory')}
              {v.maintenance_count})
            </p>
            {v.maintenance_logs.length === 0 ? (
              <p className="text-xs text-muted-foreground">{tr('pageUiNoMaintenancePeriod')}</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto ps-1">
                {v.maintenance_logs.map((log) => (
                  <VehicleMaintenanceLog key={log.id} log={log} />
                ))}
              </div>
            )}
          </div>

          {/* Fuel/km summary */}
          {(v.total_km > 0 || v.total_fuel_cost > 0) && (
            <div>
              <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5">
                <Fuel size={12} /> {tr('pageUiDistanceFuelPeriod')}
              </p>
              <div className="flex gap-4 text-xs">
                <div className="bg-background border border-border/60 rounded-xl px-3 py-2">
                  <p className="text-muted-foreground">{tr('pageUiTotalDistance')}</p>
                  <p className="font-bold text-foreground">
                    {v.total_km.toLocaleString('en-US')} {tr('pageUiKm')}
                  </p>
                </div>
                <div className="bg-background border border-border/60 rounded-xl px-3 py-2">
                  <p className="text-muted-foreground">{tr('pageUiFuelCost')}</p>
                  <p className="font-bold text-amber-600">
                    {formatCurrency(v.total_fuel_cost, tr('pageUiSar'))}
                  </p>
                </div>
                {v.total_km > 0 && v.total_fuel_cost > 0 && (
                  <div className="bg-background border border-border/60 rounded-xl px-3 py-2">
                    <p className="text-muted-foreground">{tr('pageUiCostPerKm')}</p>
                    <p className="font-bold">
                      {(v.total_fuel_cost / v.total_km).toFixed(2)} {tr('pageUiSar')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────── Main Page ─────────────── */
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'maintenance_cost', label: 'pageUiHighestMaintenanceCost' },
  { value: 'maintenance_count', label: 'pageUiMostMaintenance' },
  { value: 'fuel_cost', label: 'pageUiHighestFuelCost' },
  { value: 'km', label: 'pageUiHighestDistance' },
  { value: 'plate', label: 'pageUiPlateNumber' },
];

const VehicleReportPage = () => {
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
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {['vehicles', 'motorcycles', 'cars', 'maintenance', 'fuel', 'documents'].map((key) => (
          <Skeleton key={key} className="h-20 rounded-2xl" />
        ))}
      </div>
    );
  }

  function renderReportSearchToolbar() {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search
            className="absolute inset-inline-start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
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
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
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
            <label htmlFor="filter-type" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiVehicleType')}
            </label>
            {renderReportVehicleType()}
          </div>
          <div>
            <label htmlFor="filter-status" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiStatus')}
            </label>
            {renderReportStatus()}
          </div>
          <div>
            <label htmlFor="filter-sort" className="text-xs text-muted-foreground mb-1 block">
              {tr('pageUiSortBy')}
            </label>
            {renderReportSort()}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-card border border-border/60 rounded-2xl p-4 shadow-sm">
        {renderReportFilterFields()}
      </div>
    );
  }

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
            <Skeleton key={key} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      );
    }
    if (sorted.length === 0 && !query.isError) {
      return (
        <div className="py-16 text-center bg-card border border-border/60 rounded-2xl">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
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
                ? new Date(log.maintenance_date).toLocaleDateString('ar-SA')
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
    if (v.insurance_expiry) html += `<span>تأمين: ${v.insurance_expiry}</span>`;
    if (v.registration_expiry) html += `<span>تسجيل: ${v.registration_expiry}</span>`;
    if (v.authorization_expiry) html += `<span>تفويض: ${v.authorization_expiry}</span>`;
    html += '</div>';
    return html;
  };

  const generateRowHtml = (v: VehicleReportRow) => {
    const statusLabel = i18n.getFixedT('ar')(STATUS_LABELS[v.status]?.label ?? v.status);
    const logsHtml =
      v.maintenance_logs.length === 0
        ? '<tr><td colspan="4" style="text-align:center;color:#061735;">لا توجد صيانات</td></tr>'
        : v.maintenance_logs
            .map(
              (l) => `
        <tr>
          <td>${l.maintenance_date ? new Date(l.maintenance_date).toLocaleDateString('ar-SA') : ''}</td>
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
    const totalCost = sorted.reduce((s, v) => s + v.total_maintenance_cost + v.total_fuel_cost, 0);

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
    .docs-row { background:#fefce8; padding:5px 12px; font-size:11px; color:#854d0e; display:flex; gap:12px; border:1px solid #fef08a; border-top:none; }
    table { width:100%; border-collapse:collapse; font-size:12px; margin-top:0; }
    th,td { border:1px solid #cbd5e1; padding:6px 8px; }
    th { background:#f8fafc; font-weight:bold; color:#334155; }
    tr:nth-child(even) { background:#f8fafc; }
    .total { text-align:left; font-size:14px; font-weight:bold; margin-top:16px; }
    @media print { body{padding:0;} .vehicle-block{page-break-inside:avoid;} }
`;

    const bodyHtml = `
  ${buildCompanyHeaderHtml(branding)}
  <h1>تقرير المركبات الشامل</h1>
  <div class="meta">
    تاريخ الاستخراج: ${formatStandardDateTime()}
    ${fromDate || toDate ? ` | الفترة: من ${fromDate || 'البداية'} إلى ${toDate || 'النهاية'}` : ''}
  </div>
  <div class="summary">
    <span>إجمالي المركبات: <strong>${sorted.length}</strong></span>
    <span>إجمالي تكاليف الصيانة: <strong>${formatCurrency(kpis.totalMaintenanceCost)}</strong></span>
    <span>إجمالي تكاليف الوقود: <strong>${formatCurrency(kpis.totalFuelCost)}</strong></span>
    <span>إجمالي الكيلومترات: <strong>${kpis.totalKm.toLocaleString('en-US')} كم</strong></span>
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

function maintenanceDateLabel(date: string | null, language: string | undefined): string {
  if (!date) return '—';
  return new Date(date).toLocaleDateString(language === 'en' ? 'en-US' : 'ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function VehicleMaintenanceLog({
  log,
}: Readonly<{ log: VehicleReportRow['maintenance_logs'][number] }>) {
  const { t: tr, i18n } = useTranslation();
  const colorClass = TYPE_COLORS[log.type] ?? TYPE_COLORS['أخرى'];
  return (
    <div className="bg-background border border-border/60 rounded-xl p-3 text-xs">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2">
          <span className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${colorClass}`}>
            {log.type}
          </span>
          <span className="text-muted-foreground">
            {maintenanceDateLabel(log.maintenance_date, i18n.resolvedLanguage)}
          </span>
          {log.odometer_reading && (
            <span className="text-muted-foreground">
              {log.odometer_reading.toLocaleString()} {tr('pageUiKm')}
            </span>
          )}
        </div>
        <span className="font-bold text-foreground">
          {formatCurrency(log.total_cost, tr('pageUiSar'))}
        </span>
      </div>
      {log.notes && <p className="text-muted-foreground leading-relaxed mb-1">{log.notes}</p>}
      {log.parts.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/40 mt-1">
          {log.parts.map((p) => (
            <span
              key={p.name_ar}
              className="bg-muted/60 px-2 py-0.5 rounded text-[10px] text-muted-foreground"
            >
              {p.name_ar} ×{p.quantity_used}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function VehicleReportHeader({
  showFilters,
  setShowFilters,
  exportToExcel,
  printReport,
  exportDisabled,
}: Readonly<{
  showFilters: boolean;
  setShowFilters: (value: boolean) => void;
  exportToExcel: () => Promise<void>;
  printReport: () => void;
  exportDisabled: boolean;
}>) {
  function renderReportTitle() {
    return (
      <h1 className="page-title flex items-center gap-2">
        <ClipboardList size={18} /> {tr('pageUiFullVehicleReport')}
      </h1>
    );
  }

  function renderVehicleReportActions() {
    return (
      <div className="flex gap-2 flex-wrap">
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-xl gap-1.5"
          onClick={() => setShowFilters(!showFilters)}
        >
          <Filter size={14} /> {tr('pageUiFilters')}{' '}
          {showFilters ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-xl gap-1.5"
          onClick={exportToExcel}
          disabled={exportDisabled}
        >
          <Download size={14} /> Excel
        </Button>
        <Button
          size="sm"
          className="h-9 rounded-xl gap-1.5"
          onClick={printReport}
          disabled={exportDisabled}
        >
          <Printer size={14} /> {tr('pageUiPrintPdf')}
        </Button>
      </div>
    );
  }

  const { t: tr } = useTranslation();
  return (
    <div className="flex-shrink-0 space-y-1">
      <nav className="page-breadcrumb">
        <span>{tr('pageUiHome')}</span>
        <span className="page-breadcrumb-sep">/</span>
        <span>{tr('pageUiFleetManagement')}</span>
        <span className="page-breadcrumb-sep">/</span>
        <span>{tr('pageUiVehicleReport')}</span>
      </nav>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          {renderReportTitle()}
          <p className="text-sm text-muted-foreground">{tr('pageUiVehicleReportDescription')}</p>
        </div>
        {renderVehicleReportActions()}
      </div>
    </div>
  );
}
