import { useTranslation } from 'react-i18next';
import { Download, Printer, ChevronDown, ChevronUp, ClipboardList, Filter } from 'lucide-react';
import { formatCurrency, ARABIC_LOCALE } from '@shared/lib/formatters';
import { Button } from '@shared/components/ui/button';
import type { VehicleReportRow } from '@services/vehicleReportService';

export const TYPE_COLORS: Record<string, string> = {
  'غيار زيت': 'bg-warning/10 text-foreground',
  'صيانة دورية': 'bg-info/10 text-info',
  إطارات: 'bg-muted text-foreground',
  بطارية: 'bg-primary/10 text-primary',
  فرامل: 'bg-warning/10 text-foreground',
  أعطال: 'bg-destructive/10 text-destructive',
  أخرى: 'bg-muted text-muted-foreground',
};

export function maintenanceDateLabel(date: string | null, language: string | undefined): string {
  if (!date) return '—';
  return new Date(date).toLocaleDateString(language === 'en' ? 'en-US' : ARABIC_LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function VehicleMaintenanceLog({
  log,
}: Readonly<{ log: VehicleReportRow['maintenance_logs'][number] }>) {
  const { t: tr, i18n } = useTranslation();
  const colorClass = TYPE_COLORS[log.type] ?? TYPE_COLORS['أخرى'];
  return (
    <div className="bg-background border border-border/60 rounded-xl p-3 text-xs">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2">
          <span className={`font-bold px-2 py-0.5 rounded-full text-xs ${colorClass}`}>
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
              className="bg-muted/60 px-2 py-0.5 rounded text-xs text-muted-foreground"
            >
              {p.name_ar} ×{p.quantity_used}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function VehicleReportHeader({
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
  const { t: tr } = useTranslation();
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
