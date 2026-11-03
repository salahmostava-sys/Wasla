import type React from 'react';
import { useMemo, useState } from 'react';
import { Users, UserCheck, UserX, UserMinus, ShieldCheck, ShieldOff, Car, AlertTriangle, CalendarClock, MapPin, Globe2, TrendingUp } from 'lucide-react';
import type { Employee } from '@modules/employees/types/employee.types';
import { getEmployeeCities } from '@modules/employees/lib/employeeUtils';
import { buildEmployeeKpiStats } from '@modules/employees/lib/employeeKpiViewModel';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { Button } from '@shared/components/ui/button';
import { ProgressFill } from '@shared/components/ui/progress-indicators';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { tl } from '@app/i18n/literals';

interface Props {
  allEmployees: Employee[];
  onSelectEmployee?: (id: string) => void;
}
export function EmployeeKPIs({ allEmployees, onSelectEmployee }: Readonly<Props>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const [detailModal, setDetailModal] = useState<{
    isOpen: boolean;
    title: string;
    employees: Employee[];
  }>({
    isOpen: false,
    title: '',
    employees: [],
  });

  const showDetails = (title: string, list: Employee[]) => {
    setDetailModal({
      isOpen: true,
      title,
      employees: list,
    });
  };

  const stats = useMemo(() => buildEmployeeKpiStats(allEmployees), [allEmployees]);

  const cityMax = useMemo(() => Math.max(1, ...Object.values(stats.cityCount)), [stats.cityCount]);
  const natMax  = useMemo(() => Math.max(1, ...Object.values(stats.natCount)),  [stats.natCount]);

  const cityLabels: Record<string, string> = { makkah: t('makkah'), jeddah: t('jeddah') };

  if (allEmployees.length === 0) {
    return (
      <TableStatusPanel
        status="empty"
        icon={<Users aria-hidden="true" className="size-5" />}
        title={t('noEmployeeData')}
        description={tl('أضف أول موظف لتظهر هنا مؤشرات الإقامات والرخص والحالات.')}
        className="py-24"
      />
    );
  }

  const handleCityClick = (city: string) => {
    const list = stats.lists.active.filter(e => getEmployeeCities(e).includes(city));
    showDetails(t('cityEmployeeDistribution', { value: cityLabels[city] ?? city }), list);
  };

  const handleNationalityClick = (nationality: string) => {
    const list = stats.lists.active.filter(e => e.nationality === nationality);
    showDetails(t('nationalityEmployeeDistribution', { value: nationality }), list);
  };

  const handleJobClick = (job: string) => {
    const list = stats.lists.active.filter(e => e.job_title === job);
    showDetails(t('jobEmployeeDistribution', { value: job }), list);
  };

  return (
    <div className="space-y-6" dir={isRTL ? 'rtl' : 'ltr'}>

      {/* ── القسم الأول: الملخص العام ── */}
      <Section title={t('generalSummary')} icon={<TrendingUp size={16} />}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard icon={<Users size={20} />} label={t('totalEmployees')} value={stats.total} color="blue" onClick={() => showDetails(t('totalEmployees'), stats.lists.all)} />
          <KpiCard icon={<UserCheck size={20} />} label={t('active')} value={stats.active} color="green" onClick={() => showDetails(t('activeEmployees'), stats.lists.activeRaw)} />
          <KpiCard icon={<UserMinus size={20} />} label={t('inactive')} value={stats.inactive} color="yellow" onClick={() => showDetails(t('inactiveEmployees'), stats.lists.inactive)} />
          <KpiCard icon={<UserX size={20} />} label={t('ended')} value={stats.ended} color="gray" onClick={() => showDetails(t('endedEmployees'), stats.lists.ended)} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-3">
          <KpiCard icon={<CalendarClock size={20} />} label={t('newEmployeesThisMonth')} value={stats.newThisMonth} color="purple" onClick={() => showDetails(t('newEmployeesThisMonth'), stats.lists.newThisMonth)} />
          {stats.avgAge !== null && (
            <KpiCard icon={<Users size={20} />} label={t('averageAge')} value={t('yearsCount', { count: stats.avgAge })} color="blue" />
          )}
        </div>
      </Section>

      {/* ── القسم الثاني: حالة الكفالة ── */}
      <Section title={t('sponsorshipStatus')} icon={<ShieldCheck size={16} />}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard label={t('sponsored')} value={stats.sponsoredRawCount} color="green" icon={<ShieldCheck size={20} />} onClick={() => showDetails(t('sponsored'), stats.lists.sponsoredRaw)} />
          <KpiCard label={t('notSponsored')} value={stats.notSponsoredRawCount} color="gray" icon={<ShieldOff size={20} />} onClick={() => showDetails(t('notSponsored'), stats.lists.notSponsoredRaw)} />
          <KpiCard label={t('absconded')} value={stats.absconded} color="red" icon={<UserX size={20} />} onClick={() => showDetails(t('absconded'), stats.lists.absconded)} />
          <KpiCard label={t('terminated')} value={stats.terminated} color="orange" icon={<UserMinus size={20} />} onClick={() => showDetails(t('terminated'), stats.lists.terminated)} />
        </div>
        <div className="mt-2">
          <SponsorshipBar
            sponsored={stats.sponsoredRawCount} notSponsored={stats.notSponsoredRawCount}
            absconded={stats.absconded} terminated={stats.terminated}
            total={stats.total}
          />
        </div>
      </Section>

      {/* ── القسم الثالث: حالة الرخصة ── */}
      <Section title={t('licenseStatusSection')} icon={<Car size={16} />}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <KpiCard label={t('hasLicense')} value={stats.hasLicense} color="green" icon={<Car size={20} />} onClick={() => showDetails(t('hasLicense'), stats.lists.hasLicense)} />
          <KpiCard label={t('noLicense')} value={stats.noLicense} color="red" icon={<Car size={20} />} onClick={() => showDetails(t('noLicense'), stats.lists.noLicense)} />
          <KpiCard label={t('applied')} value={stats.applied} color="yellow" icon={<Car size={20} />} onClick={() => showDetails(t('applied'), stats.lists.applied)} />
        </div>
      </Section>

      {/* ── القسم الرابع: تنبيهات الوثائق ── */}
      <Section title={t('documentAlerts')} icon={<AlertTriangle size={16} />}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <AlertCard label={t('expiredResidency')} value={stats.residencyExpired} severity="danger" onClick={() => showDetails(t('employeesWithExpiredResidency'), stats.lists.residencyExpired)} />
          <AlertCard label={t('residencyExpiresIn30')} value={stats.residencyExpiring30} severity="warning" onClick={() => showDetails(t('employeesResidencyExpiring30'), stats.lists.residencyExpiring30)} />
          <AlertCard label={t('residencyExpiresIn60')} value={stats.residencyExpiring60} severity="info" onClick={() => showDetails(t('employeesResidencyExpiring60'), stats.lists.residencyExpiring60)} />
          <AlertCard label={t('expiredHealthInsurance')} value={stats.insuranceExpired} severity="danger" onClick={() => showDetails(t('employeesWithExpiredInsurance'), stats.lists.insuranceExpired)} />
          <AlertCard label={t('insuranceExpiresIn30')} value={stats.insuranceExpiring30} severity="warning" onClick={() => showDetails(t('employeesInsuranceExpiring30'), stats.lists.insuranceExpiring30)} />
          <AlertCard label={t('expiredDrivingLicense')} value={stats.licenseExpired} severity="danger" onClick={() => showDetails(t('employeesWithExpiredLicense'), stats.lists.licenseExpired)} />
          <AlertCard label={t('licenseExpiresIn30')} value={stats.licenseExpiring30} severity="warning" onClick={() => showDetails(t('employeesLicenseExpiring30'), stats.lists.licenseExpiring30)} />
          <AlertCard label={t('probationExpiresIn7')} value={stats.probationExpiring7} severity="danger" onClick={() => showDetails(t('employeesProbationExpiring7'), stats.lists.probationExpiring7)} />
          <AlertCard label={t('probationExpiresIn30')} value={stats.probationExpiring30} severity="warning" onClick={() => showDetails(t('employeesProbationExpiring30'), stats.lists.probationExpiring30)} />
        </div>
      </Section>

      {/* ── التوزيعات (مدن، جنسيات، مسميات) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ── القسم الخامس: توزيع المدن ── */}
        {Object.keys(stats.cityCount).length > 0 && (
          <Section title={t('employeesByCity')} icon={<MapPin size={16} />}>
            <div className="space-y-2">
              {Object.entries(stats.cityCount)
                .sort(([, a], [, b]) => b - a)
                .map(([city, count]) => (
                  <BarRow
                    key={city}
                    label={cityLabels[city] ?? city}
                    value={count}
                    max={cityMax}
                    total={stats.activeCount}
                    color="bg-primary"
                    onClick={() => handleCityClick(city)}
                  />
                ))}
            </div>
          </Section>
        )}

        {/* ── القسم السادس: توزيع الجنسيات ── */}
        {Object.keys(stats.natCount).length > 0 && (
          <Section title={t('employeesByNationality')} icon={<Globe2 size={16} />}>
            <div className="space-y-2">
              {Object.entries(stats.natCount)
                .sort(([, a], [, b]) => b - a)
                .slice(0, 10)
                .map(([nat, count]) => (
                  <BarRow
                    key={nat}
                    label={nat}
                    value={count}
                    max={natMax}
                    total={stats.activeCount}
                    color="bg-info"
                    onClick={() => handleNationalityClick(nat)}
                  />
                ))}
            </div>
          </Section>
        )}

        {/* ── القسم السابع: توزيع المسميات الوظيفية ── */}
        {Object.keys(stats.jobCount).length > 0 && (
          <Section title={t('topJobTitles')} icon={<Users size={16} />}>
            <div className="space-y-2">
              {Object.entries(stats.jobCount)
                .sort(([, a], [, b]) => b - a)
                .slice(0, 8)
                .map(([job, count]) => (
                  <BarRow
                    key={job}
                    label={job}
                    value={count}
                    max={Math.max(1, ...Object.values(stats.jobCount))}
                    total={stats.activeCount}
                    color="bg-primary"
                    onClick={() => handleJobClick(job)}
                  />
                ))}
            </div>
          </Section>
        )}
      </div>

      {/* Modal to show list of employees */}
      <Dialog open={detailModal.isOpen} onOpenChange={(open) => setDetailModal(prev => ({ ...prev, isOpen: open }))}>
        <DialogContent className="max-w-lg w-[90vw] max-h-[85vh] flex flex-col p-6 rounded-2xl border bg-card text-foreground" dir={isRTL ? 'rtl' : 'ltr'}>
          <DialogHeader className="pb-3 border-b text-start">
            <DialogTitle className="text-lg font-bold text-foreground">
              {detailModal.title}
            </DialogTitle>
          </DialogHeader>
          
          <ScrollArea className="flex-1 mt-4 overflow-y-auto ps-1">
            <div className="space-y-2">
              {detailModal.employees.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-6">{t('noEmployees')}</p>
              ) : (
                detailModal.employees.map((emp) => (
                  <Button variant="ghost"
                    key={emp.id} 
                    type="button"
                    onClick={() => {
                      setDetailModal(prev => ({ ...prev, isOpen: false }));
                      onSelectEmployee?.(emp.id);
                    }}
                    className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-muted/50 cursor-pointer transition-colors border border-transparent hover:border-border/40 text-start"
                  >
                    <div className="flex flex-col text-start">
                      <span className="font-semibold text-sm text-foreground hover:text-primary transition-colors">
                        {emp.name}
                      </span>
                      <span className="text-xs text-muted-foreground mt-0.5">
                        {emp.job_title || t('withoutJobTitle')} {emp.nationality ? `• ${emp.nationality}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
                        {t('viewProfile')}
                      </span>
                    </div>
                  </Button>
                ))
              )}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Section({ title, icon, children }: Readonly<{ title: string; icon: React.ReactNode; children: React.ReactNode }>) {
  return (
    <div className="border bg-card shadow-sm overflow-hidden rounded-2xl">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/30">
        <span className="text-muted-foreground">{icon}</span>
        <h3 className="font-semibold text-sm text-foreground">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

const COLOR_MAP = {
  blue:   { bg: 'bg-primary/10',   icon: 'text-primary',   val: 'text-primary'   },
  green:  { bg: 'bg-success/10',  icon: 'text-success',  val: 'text-success'  },
  red:    { bg: 'bg-destructive/10',      icon: 'text-destructive',    val: 'text-destructive'      },
  yellow: { bg: 'bg-warning/10',icon: 'text-warning', val: 'text-warning' },
  orange: { bg: 'bg-warning/10',icon: 'text-warning', val: 'text-warning' },
  gray:   { bg: 'bg-muted/40',                       icon: 'text-muted-foreground', val: 'text-foreground'               },
  purple: { bg: 'bg-primary/10',icon: 'text-primary', val: 'text-primary' },
};

function KpiCard({
  icon, label, value, color = 'blue', onClick,
}: Readonly<{
  icon: React.ReactNode;
  label: string;
  value: number | string;
  color?: keyof typeof COLOR_MAP;
  onClick?: () => void;
}>) {
  const c = COLOR_MAP[color];
  if (onClick) {
    return (
      <Button
        variant="ghost"
        type="button"
        onClick={onClick}
        className={`w-full h-auto min-h-[84px] text-start rounded-xl p-3.5 flex flex-col items-start justify-between gap-1.5 whitespace-normal font-normal ${c.bg} cursor-pointer hover:opacity-85 transition-opacity border border-transparent hover:border-border/40 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50`}
      >
        <div className={`${c.icon}`}>{icon}</div>
        <div className={`text-2xl font-bold tabular-nums ${c.val}`}>{value}</div>
        <div className="text-xs text-muted-foreground leading-snug">{label}</div>
      </Button>
    );
  }

  return (
    <div className={`rounded-xl min-h-[84px] p-3.5 flex flex-col items-start justify-between gap-1.5 ${c.bg}`}>
      <div className={`${c.icon}`}>{icon}</div>
      <div className={`text-2xl font-bold tabular-nums ${c.val}`}>{value}</div>
      <div className="text-xs text-muted-foreground leading-snug">{label}</div>
    </div>
  );
}

const SEVERITY = {
  danger:  { bg: 'bg-destructive/10',      border: 'border-destructive/30',    val: 'text-destructive',    label: 'text-destructive'    },
  warning: { bg: 'bg-warning/10', border: 'border-warning/30', val: 'text-warning', label: 'text-warning' },
  info:    { bg: 'bg-primary/10',     border: 'border-primary/30',  val: 'text-primary',  label: 'text-primary'  },
};

function AlertCard({ label, value, severity, onClick }: Readonly<{ label: string; value: number; severity: keyof typeof SEVERITY; onClick?: () => void }>) {
  const s = SEVERITY[severity];
  const isEmpty = value === 0;
  
  if (!isEmpty && onClick) {
    return (
      <Button
        variant="ghost"
        type="button"
        onClick={onClick}
        className={`w-full h-auto min-h-[84px] text-start rounded-xl border p-3.5 flex flex-col items-start justify-between gap-1 whitespace-normal font-normal ${s.bg} ${s.border} cursor-pointer hover:opacity-85 transition-opacity focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50`}
      >
        <div className={`text-2xl font-bold tabular-nums ${s.val}`}>{value}</div>
        <div className={`text-xs leading-snug ${s.label}`}>{label}</div>
      </Button>
    );
  }

  return (
    <div className={`rounded-xl border min-h-[84px] p-3.5 flex flex-col items-start justify-between gap-1 ${isEmpty ? 'bg-muted/20 border-border opacity-60' : s.bg + ' ' + s.border}`}>
      <div className={`text-2xl font-bold tabular-nums ${isEmpty ? 'text-muted-foreground' : s.val}`}>{value}</div>
      <div className={`text-xs leading-snug ${isEmpty ? 'text-muted-foreground' : s.label}`}>{label}</div>
    </div>
  );
}

function BarRow({ label, value, max, total, color, onClick }: Readonly<{ label: string; value: number; max: number; total: number; color: string; onClick?: () => void }>) {
  const pct = Math.round((value / Math.max(1, max)) * 100);
  const share = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0';

  if (onClick) {
    return (
      <Button
        variant="ghost"
        type="button"
        onClick={onClick}
        className="w-full h-auto flex items-center gap-3 p-2 rounded-lg cursor-pointer hover:bg-muted/40 transition-colors text-start focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50 font-normal whitespace-normal"
      >
        <div className="w-28 text-xs text-muted-foreground truncate text-start shrink-0">{label}</div>
        <div className="flex-1 h-5 bg-muted rounded-full overflow-hidden">
          <ProgressFill value={pct} className={`rounded-full ${color}`} />
        </div>
        <div className="text-xs font-semibold tabular-nums w-8 text-start">{value}</div>
        <div className="text-xs text-muted-foreground w-10 text-start">{share}%</div>
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-3 p-1 rounded-lg">
      <div className="w-28 text-xs text-muted-foreground truncate text-start shrink-0">{label}</div>
      <div className="flex-1 h-5 bg-muted rounded-full overflow-hidden">
        <ProgressFill value={pct} className={`rounded-full ${color}`} />
      </div>
      <div className="text-xs font-semibold tabular-nums w-8 text-start">{value}</div>
      <div className="text-xs text-muted-foreground w-10 text-start">{share}%</div>
    </div>
  );
}

function SponsorshipBar({ sponsored, notSponsored, absconded, terminated, total }: Readonly<{
  sponsored: number; notSponsored: number; absconded: number; terminated: number; total: number;
}>) {
  const { t } = useTranslation();
  if (total === 0) return null;
  const pctOf = (n: number) => `${((n / total) * 100).toFixed(1)}%`;
  const widthOf = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="space-y-1" role="img" aria-label={t('sponsorshipDistribution')}>
      <div className="h-4 rounded-full overflow-hidden flex gap-0.5" aria-hidden="true">
        {sponsored > 0 && <div className="bg-success h-full" style={{ width: widthOf(sponsored) }} title={`${t('sponsored')}: ${sponsored}`} />}
        {notSponsored > 0 && <div className="bg-muted-foreground h-full" style={{ width: widthOf(notSponsored) }} title={`${t('notSponsored')}: ${notSponsored}`} />}
        {absconded > 0 && <div className="bg-destructive h-full" style={{ width: widthOf(absconded) }} title={`${t('absconded')}: ${absconded}`} />}
        {terminated > 0 && <div className="bg-warning/60 h-full" style={{ width: widthOf(terminated) }} title={`${t('terminated')}: ${terminated}`} />}
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground flex-wrap">
        {sponsored > 0 && <span className="flex items-center gap-1"><span aria-hidden="true" className="inline-block w-2 h-2 rounded-full bg-success" />{t('sponsored')} {pctOf(sponsored)}</span>}
        {notSponsored > 0 && <span className="flex items-center gap-1"><span aria-hidden="true" className="inline-block w-2 h-2 rounded-full bg-muted-foreground" />{t('notSponsored')} {pctOf(notSponsored)}</span>}
        {absconded > 0 && <span className="flex items-center gap-1"><span aria-hidden="true" className="inline-block w-2 h-2 rounded-full bg-destructive" />{t('absconded')} {pctOf(absconded)}</span>}
        {terminated > 0 && <span className="flex items-center gap-1"><span aria-hidden="true" className="inline-block w-2 h-2 rounded-full bg-warning/60" />{t('terminated')} {pctOf(terminated)}</span>}
      </div>
    </div>
  );
}
