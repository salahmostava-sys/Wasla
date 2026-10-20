import { useTranslation } from 'react-i18next';
import { Car, Bike, Wrench, Fuel, AlertTriangle, FileText, ChevronDown, ChevronUp, User, Shield, Bell } from 'lucide-react';
import { formatCurrency, todayISO, daysFromTodayISO, ARABIC_LOCALE } from '@shared/lib/formatters';
import { Button } from '@shared/components/ui/button';
import type { VehicleReportRow } from '@services/vehicleReportService';
import { VehicleMaintenanceLog } from '@modules/maintenance/components/VehicleReportSections';

/* ─────────────── helpers ─────────────── */
export const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  active: {
    label: 'pageUiActive',
    color: 'bg-success/10 text-success',
  },
  inactive: { label: 'pageUiStopped', color: 'bg-muted text-foreground' },
  maintenance: {
    label: 'pageUiMaintenance',
    color: 'bg-warning/10 text-foreground',
  },
  breakdown: {
    label: 'pageUiBroken',
    color: 'bg-destructive/10 text-destructive',
  },
  rental: {
    label: 'pageUiRental',
    color: 'bg-info/10 text-info',
  },
  ended: { label: 'pageUiEnded', color: 'bg-muted text-muted-foreground' },
};

export const DOC_LABELS: Record<string, string> = {
  license: 'pageUiLicense',
  insurance: 'pageUiInsurance',
  registration: 'pageUiRegistration',
  authorization: 'pageUiAuthorization',
  other: 'pageUiOther',
};

export function docExpiryStatus(expiry: string | null): 'ok' | 'soon' | 'expired' {
  if (!expiry) return 'ok';
  const today = todayISO();
  const soon = daysFromTodayISO(30);
  if (expiry < today) return 'expired';
  if (expiry <= soon) return 'soon';
  return 'ok';
}

export function getExpiryBadgeStyle(s: 'ok' | 'soon' | 'expired') {
  if (s === 'expired')
    return 'bg-destructive/10 text-destructive border-destructive/30 ';
  if (s === 'soon')
    return 'bg-warning/10 text-foreground border-warning/30 ';
  return 'bg-success/10 text-success border-success/30 ';
}

export function ExpiryBadge({ date, label }: Readonly<{ date: string | null; label: string }>) {
  const { i18n } = useTranslation();
  if (!date) return null;
  const s = docExpiryStatus(date);
  const cls = getExpiryBadgeStyle(s);
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs border px-1.5 py-0.5 rounded-full font-medium ${cls}`}
    >
      {label}:{' '}
      {new Date(date).toLocaleDateString(i18n.resolvedLanguage === 'en' ? 'en-US' : ARABIC_LOCALE, {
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
export function VehicleCard({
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
    <div className="bg-card border border-border/60 rounded-lg overflow-hidden shadow-sm hover:border-border transition-colors">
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
              ? 'bg-info/10 text-info'
              : 'bg-primary/10 text-primary'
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
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${status.color}`}>
              {tr(status.label)}
            </span>
            {hasDocAlert && (
              <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-warning/10 text-foreground flex items-center gap-0.5">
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
            <p className="text-xs text-muted-foreground">{tr('pageUiMaintenance')}</p>
            <p className="text-sm font-bold text-destructive ">
              {formatCurrency(v.total_maintenance_cost, tr('pageUiSar'))}
            </p>
          </div>
          {v.total_km > 0 && (
            <div>
              <p className="text-xs text-muted-foreground">{tr('pageUiKm')}</p>
              <p className="text-sm font-bold">{v.total_km.toLocaleString('en-US')}</p>
            </div>
          )}
          {v.total_fuel_cost > 0 && (
            <div>
              <p className="text-xs text-muted-foreground">{tr('pageUiFuel')}</p>
              <p className="text-sm font-bold text-warning ">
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
              <p className="font-bold text-destructive">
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
                <p className="font-bold text-warning">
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
                    className="text-xs px-2.5 py-1 bg-background border border-border/60 rounded-lg hover:border-primary transition-colors text-foreground"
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
                  <p className="font-bold text-warning">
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
