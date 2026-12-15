import { formatCurrency, formatStandardDateTime, ARABIC_LOCALE } from '@shared/lib/formatters';

import { useState, useMemo, useEffect } from 'react';
import { Search, Car, Banknote, Wrench, Calendar, Printer, FileText, ChevronDown, X } from 'lucide-react';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { Input } from '@shared/components/ui/input';
import { MultiSelect } from '@shared/components/ui/multi-select';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useMaintenanceLogs } from '@modules/maintenance/hooks/useMaintenanceData';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { buildCompanyHeaderHtml, buildCompanyFooterHtml } from '@shared/lib/documentBranding';
import type { MaintenanceLogWithDetails } from '@services/maintenanceService';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import { logError } from '@shared/lib/logger';
import { escapeHtml } from '@shared/lib/security';
import { printHtmlDocument } from '@shared/lib/printing';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { DateRangeField } from '@shared/components/DateRangeField';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { buildInvoiceReportOptions } from '@modules/maintenance/lib/invoiceReportOptions';
import { useTl } from '@app/i18n/literals';


const TYPE_COLORS: Record<string, string> = {
  'غيار زيت':    'bg-warning/10 text-foreground',
  'صيانة دورية': 'bg-info/10 text-info',
  'إطارات':      'bg-muted text-foreground',
  'بطارية':      'bg-primary/10 text-primary',
  'فرامل':       'bg-warning/10 text-foreground',
  'أعطال':       'bg-destructive/10 text-destructive',
  'أخرى':        'bg-muted text-muted-foreground',
};

type VehicleGroup = {
  vehicle_id: string;
  plate_number: string;
  type: string;
  logs: MaintenanceLogWithDetails[];
  total_cost: number;
};

function invoiceNumbersForLog(log: MaintenanceLogWithDetails): string[] {
  return Array.from(new Set(
    (log.maintenance_parts ?? [])
      .map((part) => part.spare_parts?.invoice_number?.trim())
      .filter((invoiceNumber): invoiceNumber is string => Boolean(invoiceNumber)),
  ));
}

interface VehicleGroupCardProps {
  readonly group: VehicleGroup;
}

function VehicleGroupCard({ group }: Readonly<VehicleGroupCardProps>) {
  const tl = useTl();
  const uniqueTypes = useMemo(() => Array.from(new Set(group.logs.map(l => l.type))), [group.logs]);
  
  const uniqueParts = useMemo(() => {
    const parts = group.logs
      .flatMap(l => l.maintenance_parts ?? [])
      .map(p => p.spare_parts?.name_ar)
      .filter((name): name is string => typeof name === 'string' && name.trim() !== '');
    return Array.from(new Set(parts));
  }, [group.logs]);

  const typesText = uniqueTypes.join('، ') || tl('صيانة عامة');

  return (
    <details className="group bg-card border border-border/60 rounded-xl overflow-hidden">
      <summary className="px-4 py-4 hover:bg-muted/50 transition-colors cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between w-full ps-2 gap-4">
          
          {/* Right side: Vehicle plate number & icon */}
          <div className="flex items-center gap-3 min-w-[180px] shrink-0">
            <div className="w-10 h-10 rounded-full bg-info/10 text-info flex items-center justify-center shrink-0">
              <Car size={20} />
            </div>
            <div className="flex flex-col items-start text-start min-w-0">
              <span className="font-bold text-base truncate">{group.plate_number}</span>
              <span className="text-xs text-muted-foreground">{tl('{{type}} • {{count}} عمليات صيانة', { type: group.type, count: group.logs.length })}</span>
            </div>
          </div>

          {/* Middle side: Repairs and parts summary */}
          <div className="flex-1 min-w-0 text-start md:px-4">
            <span className="text-sm font-semibold text-foreground truncate block">
              {typesText}
            </span>
            {uniqueParts.length > 0 && (
              <span className="text-xs text-muted-foreground truncate block mt-0.5" title={uniqueParts.join('، ')}>
                {tl('قطع:')}{' '}{uniqueParts.join('، ')}
              </span>
            )}
          </div>

          {/* Left side: Cost & Expand Indicator */}
          <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-border/30">
            <div className="flex items-center gap-1.5 text-destructive ">
              <Banknote size={16} className="shrink-0" />
              <span className="font-bold text-lg">{formatCurrency(group.total_cost)}</span>
            </div>
            <ChevronDown size={18} className="text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </div>

        </div>
      </summary>
      <div className="px-4 pb-4 pt-1 bg-muted/10 border-t border-border/40 shadow-inner group-open:block hidden">
        <div className="space-y-3 mt-3">
          {group.logs.map(log => {
            const colorClass = TYPE_COLORS[log.type] ?? TYPE_COLORS['أخرى'];
            const dateFormatted = log.maintenance_date
              ? new Date(log.maintenance_date).toLocaleDateString(ARABIC_LOCALE, { year: 'numeric', month: 'short', day: 'numeric' })
              : '—';
            
            return (
              <div key={log.id} className="bg-background border border-border/60 rounded-lg p-3 shadow-sm">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${colorClass}`}>
                      {log.type}
                    </span>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Calendar size={12} />
                      {dateFormatted}
                    </div>
                  </div>
                  <span className="text-sm font-bold text-foreground">
                    {formatCurrency(Number(log.total_cost))}
                  </span>
                </div>
                {log.notes && (
                  <p className="text-xs text-muted-foreground mb-2 leading-relaxed">
                    {log.notes}
                  </p>
                )}
                {invoiceNumbersForLog(log).length > 0 && (
                  <p className="text-xs text-muted-foreground mb-2">
                    {tl('الفاتورة:')}{' '}<span className="font-medium text-foreground">{invoiceNumbersForLog(log).join('، ')}</span>
                  </p>
                )}
                {(log.employees?.name || log.odometer_reading != null) && (
                  <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
                    {log.employees?.name && <span>{tl('السائق: {{name}}', { name: log.employees.name })}</span>}
                    {log.odometer_reading != null && <span>{tl('قراءة العداد: {{value}} كم', { value: log.odometer_reading.toLocaleString('en-US') })}</span>}
                  </p>
                )}
                {log.maintenance_parts && log.maintenance_parts.length > 0 && (
                  <div className="space-y-1 border-t border-border/50 pt-2 mt-2">
                    {log.maintenance_parts.map(p => (
                      <div key={p.id} className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
                        <div className="flex min-w-0 items-start gap-1">
                          <Wrench size={10} className="mt-0.5 shrink-0" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{p.spare_parts?.name_ar ?? '—'}</span>
                        </div>
                        <span className="shrink-0 whitespace-nowrap">
                          {p.quantity_used} × {Number(p.cost_at_time).toLocaleString('en-US')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

export function VehicleReportsTab() {
  const tl = useTl();
  const logsQ = useMaintenanceLogs();
  const { branding } = useCompanyBranding();
  const [search, setSearch] = usePersistentState('report:vehicles:search:v1', '', isStringValue);
  const [fromDate, setFromDate] = usePersistentState('report:vehicles:date-from:v1', '', isStringValue);
  const [toDate, setToDate] = usePersistentState('report:vehicles:date-to:v1', '', isStringValue);
  const [invoiceNumber, setInvoiceNumber] = usePersistentState('report:vehicles:invoice-number:v1', '', isStringValue);
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);

  const logs = useMemo(() => logsQ.data ?? [], [logsQ.data]);
  const invoiceOptions = useMemo(() => buildInvoiceReportOptions(logs), [logs]);

  const filteredLogsByDate = useMemo(() => {
    return logs.filter((log) => {
      if (!log.maintenance_date) return true;
      const logD = log.maintenance_date.split('T')[0];
      if (fromDate && logD < fromDate) return false;
      if (toDate && logD > toDate) return false;
      if (invoiceNumber.trim()) {
        return invoiceNumbersForLog(log).includes(invoiceNumber.trim());
      }
      return true;
    });
  }, [logs, fromDate, toDate, invoiceNumber]);

  const vehicleGroups = useMemo(() => {
    const groups = new Map<string, VehicleGroup>();
    for (const log of filteredLogsByDate) {
      if (!log.vehicles) continue;
      const vehicleId = log.vehicle_id;
      let group = groups.get(vehicleId);
      if (!group) {
        group = {
          vehicle_id: vehicleId,
          plate_number: log.vehicles.plate_number,
          type: log.vehicles.type,
          logs: [],
          total_cost: 0,
        };
        groups.set(vehicleId, group);
      }
      group.logs.push(log);
      group.total_cost += Number(log.total_cost) || 0;
    }
    return Array.from(groups.values()).sort((a, b) => b.total_cost - a.total_cost);
  }, [filteredLogsByDate]);

  // بمجرد توفر بيانات المركبات، حدد الكل افتراضياً (المستخدم يقدر يلغي تحديد مركبات بعينها)
  useEffect(() => {
    if (vehicleGroups.length > 0 && selectedIds === null) {
      setSelectedIds(new Set(vehicleGroups.map(g => g.vehicle_id)));
    }
  }, [vehicleGroups, selectedIds]);

  const activeSelection = useMemo(
    () => selectedIds ?? new Set(vehicleGroups.map(g => g.vehicle_id)),
    [vehicleGroups, selectedIds]
  );

  const vehicleOptions = useMemo(
    () => vehicleGroups.map(g => ({
      value: g.vehicle_id,
      label: g.plate_number,
      description: tl('{{count}} عملية', { count: g.logs.length }),
    })),
    [vehicleGroups, tl],
  );

  const selectedVehicleIds = useMemo(() => [...activeSelection], [activeSelection]);

  const filteredGroups = useMemo(() => {
    const t = search.trim().toLowerCase();
    return vehicleGroups.filter(g => {
      if (!activeSelection.has(g.vehicle_id)) return false;
      if (!t) return true;
      return (g.plate_number || '').toLowerCase().includes(t) || (g.type || '').toLowerCase().includes(t);
    });
  }, [vehicleGroups, search, activeSelection]);
  const hasActiveFilters = Boolean(
    search.trim()
      || fromDate
      || toDate
      || invoiceNumber.trim()
      || activeSelection.size !== vehicleGroups.length,
  );
  const resetFilters = () => {
    setSearch('');
    setFromDate('');
    setToDate('');
    setInvoiceNumber('');
    setSelectedIds(null);
  };

  const exportToExcel = async () => {
    try {
      const rows = [];
      for (const group of filteredGroups) {
        if (group.logs.length === 0) {
          rows.push({
            'رقم اللوحة': group.plate_number,
            'نوع المركبة': group.type,
            'التاريخ': '',
              'نوع الصيانة': '',
              'رقم الفاتورة': '',
              'التكلفة': group.total_cost,
            'ملاحظات': 'لا توجد صيانات مسجلة',
          });
        } else {
          for (const log of group.logs) {
            rows.push({
              'رقم اللوحة': group.plate_number,
              'نوع المركبة': group.type,
              'التاريخ': log.maintenance_date ? new Date(log.maintenance_date).toLocaleDateString(ARABIC_LOCALE) : '',
              'نوع الصيانة': log.type,
              'رقم الفاتورة': invoiceNumbersForLog(log).join('، '),
              'التكلفة': Number(log.total_cost) || 0,
              'ملاحظات': log.notes || '',
            });
          }
        }
      }
      await downloadJsonWorkbook(rows, { sheetName: 'تقارير المركبات', fileName: 'Vehicle_Reports.xlsx' });
    } catch (err) {
      logError('[VehicleReportsTab] Failed to export to excel', err);
    }
  };

  const partsSummary = (log: MaintenanceLogWithDetails) =>
    (log.maintenance_parts ?? [])
      .map(p => `${escapeHtml(p.spare_parts?.name_ar ?? '—')} ×${p.quantity_used} (${formatCurrency(Number(p.cost_at_time))} للوحدة)`)
      .join('، ');

  const printReport = (mode: 'separated' | 'combined' = 'separated') => {
    let bodyHtml = '';

    if (mode === 'separated') {
      bodyHtml = filteredGroups.map((g) => {
        const tableHtml = g.logs.length === 0 ? `
              <tr>
                <td colspan="8" style="text-align: center; color: #061735;">لا توجد صيانات مسجلة</td>
              </tr>` : g.logs.map(log => `
              <tr>
                <td>${log.maintenance_date ? new Date(log.maintenance_date).toLocaleDateString(ARABIC_LOCALE) : ''}</td>
                <td>${escapeHtml(log.type)}</td>
                <td>${escapeHtml(log.employees?.name || '—')}</td>
                <td>${log.odometer_reading != null ? log.odometer_reading.toLocaleString('en-US') : '—'}</td>
                <td>${escapeHtml(invoiceNumbersForLog(log).join('، ') || '—')}</td>
                <td>${partsSummary(log) || '—'}</td>
                <td>${(Number(log.total_cost) || 0).toLocaleString('en-US')} ر.س</td>
                <td>${escapeHtml(log.notes || '')}</td>
              </tr>
            `).join('');

        return `
        <div class="page-break">
          ${buildCompanyHeaderHtml(branding)}
          <h1>تقرير صيانة المركبات والمخزون</h1>
          <div class="header-info">
            <p>تاريخ الاستخراج: ${formatStandardDateTime()}</p>
            ${fromDate || toDate ? `<p>الفترة: من ${escapeHtml(fromDate || 'البداية')} إلى ${escapeHtml(toDate || 'النهاية')}</p>` : ''}
            <p style="font-size: 15px; font-weight: bold; color: #0f172a; margin-top: 10px;">المركبة: ${escapeHtml(g.type)} - لوحة: <span style="direction: ltr; display: inline-block;">${escapeHtml(g.plate_number)}</span></p>
          </div>
          <table>
            <thead>
              <tr>
                <th>تاريخ الصيانة</th>
                <th>نوع الصيانة</th>
                <th>السائق</th>
                <th>قراءة العداد (كم)</th>
                <th>رقم الفاتورة</th>
                <th>القطع المستخدمة</th>
                <th>التكلفة</th>
                <th>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              ${tableHtml}
            </tbody>
          </table>
          <p class="totals">إجمالي تكلفة الصيانة لهذه المركبة: ${formatCurrency(g.total_cost)}</p>
        </div>
        `;
      }).join('');
    } else {
      const allRowsHtml = filteredGroups.map(g => {
        if (g.logs.length === 0) {
          return `<tr>
            <td><strong>${escapeHtml(g.type)}<br/><span style="direction: ltr; display: inline-block;">${escapeHtml(g.plate_number)}</span></strong></td>
            <td colspan="8" style="text-align: center; color: #061735;">لا توجد صيانات مسجلة</td>
          </tr>`;
        }
        return g.logs.map((log) => `
          <tr>
            <td><strong>${escapeHtml(g.type)}<br/><span style="direction: ltr; display: inline-block;">${escapeHtml(g.plate_number)}</span></strong></td>
            <td>${log.maintenance_date ? new Date(log.maintenance_date).toLocaleDateString(ARABIC_LOCALE) : ''}</td>
            <td>${escapeHtml(log.type)}</td>
            <td>${escapeHtml(log.employees?.name || '—')}</td>
            <td>${log.odometer_reading != null ? log.odometer_reading.toLocaleString('en-US') : '—'}</td>
            <td>${escapeHtml(invoiceNumbersForLog(log).join('، ') || '—')}</td>
            <td>${partsSummary(log) || '—'}</td>
            <td>${(Number(log.total_cost) || 0).toLocaleString('en-US')} ر.س</td>
            <td>${escapeHtml(log.notes || '')}</td>
          </tr>
        `).join('');
      }).join('');

      const totalCostSum = filteredGroups.reduce((sum, g) => sum + g.total_cost, 0);

      bodyHtml = `
        <div>
          ${buildCompanyHeaderHtml(branding)}
          <h1>تقرير صيانة المركبات والمخزون المجمع</h1>
          <div class="header-info">
            <p>تاريخ الاستخراج: ${formatStandardDateTime()}</p>
            ${fromDate || toDate ? `<p>الفترة: من ${escapeHtml(fromDate || 'البداية')} إلى ${escapeHtml(toDate || 'النهاية')}</p>` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th>المركبة</th>
                <th>تاريخ الصيانة</th>
                <th>نوع الصيانة</th>
                <th>السائق</th>
                <th>قراءة العداد (كم)</th>
                <th>رقم الفاتورة</th>
                <th>القطع المستخدمة</th>
                <th>التكلفة</th>
                <th>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              ${allRowsHtml}
            </tbody>
          </table>
          <p class="totals">إجمالي تكلفة الصيانة لجميع المركبات المحددة: ${formatCurrency(totalCostSum)}</p>
        </div>
      `;
    }

    const css = `
      @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Readex+Pro:wght@500;600;700&display=swap');
      body { font-family: 'Alexandria', system-ui, sans-serif; padding: 20px; margin: 0; color: #061735; background: #fff; }
      .company-name { text-align: center; font-size: 22px; font-weight: bold; margin-bottom: 5px; color: #1e293b; }
      h1 { text-align: center; margin-bottom: 5px; color: #0f172a; font-size: 18px; }
      .header-info { text-align: center; margin-bottom: 20px; font-size: 13px; color: #061735; }
      @page { size: A4 landscape; margin: 10mm; }
      table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 10px; text-align: start; font-size: 12px; }
      th, td { border: 1px solid #cbd5e1; padding: 8px; overflow-wrap: anywhere; vertical-align: top; }
      thead { display: table-header-group; }
      th { background-color: #f8fafc; font-weight: bold; color: #334155; }
      tr:nth-child(even) { background-color: #f8fafc; }
      .totals { text-align: end; margin-top: 12px; font-size: 13px; font-weight: bold; color: #0f172a; }
      @media print {
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 0; margin: 0; }
        tr { break-inside: avoid; }
        .page-break + .page-break { break-before: page; }
      }
    `;

    printHtmlDocument({
      title: tl('تقرير صيانة المركبات'),
      css,
      bodyHtml: bodyHtml + buildCompanyFooterHtml(branding),
      printDelayMs: 500,
    });
  };

  if (logsQ.isError) {
    return (
      <QueryErrorRetry
        error={logsQ.error}
        isFetching={logsQ.isFetching}
        onRetry={() => logsQ.refetch().catch(() => {})}
        title={tl('تعذر تحميل تقارير الصيانة')}
        hint={tl('تحقق من الاتصال بالإنترنت أو أعد المحاولة.')}
      />
    );
  }

  const renderLogsList = () => {
    if (logsQ.isLoading) {
      return (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
        </div>
      );
    }

    if (filteredGroups.length === 0) {
      return (
        <div className="py-12 text-center bg-card border border-border/60 rounded-xl">
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
            <Car className="text-muted-foreground" size={24} />
          </div>
          <h3 className="text-sm font-semibold mb-1">{tl('لا توجد بيانات')}</h3>
          <p className="text-xs text-muted-foreground">{tl('لم يتم العثور على مركبات مطابقة.')}</p>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={resetFilters}>
              {tl('مسح الفلاتر')}
            </Button>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {filteredGroups.map(group => (
          <VehicleGroupCard key={group.vehicle_id} group={group} />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-start">
        <div className="bg-card border border-border/60 rounded-xl px-4 py-2 flex flex-col justify-center h-16 min-w-[170px] shrink-0">
          <span className="text-xs text-muted-foreground mb-1 whitespace-nowrap">
            {invoiceNumber.trim() ? tl('المركبات التي خدمتها الفاتورة') : tl('المركبات التي تمت صيانتها')}
          </span>
          <span className="text-lg font-bold text-foreground">
            {logsQ.isLoading ? <Skeleton className="h-6 w-12" /> : vehicleGroups.length}
          </span>
        </div>

        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-4">
        {!logsQ.isLoading && vehicleGroups.length > 0 && (
          <div className="min-w-0">
            <MultiSelect
              options={vehicleOptions}
              value={selectedVehicleIds}
              onChange={(ids) => setSelectedIds(new Set(ids))}
              placeholder={tl('اختر المركبات…')}
              searchPlaceholder={tl('ابحث عن رقم لوحة…')}
              emptyText={tl('لا توجد نتائج')}
              bulkActions={{ selectAll: tl('تحديد الكل'), clear: tl('إلغاء التحديد') }}
              monoLabels
              // The filter starts with every vehicle selected, so chips would fill the
              // toolbar with the fleet before the user has filtered anything.
              maxChips={2}
              summary={(selected, total) =>
                selected === total ? 'جميع المركبات' : `${selected} من ${total} مركبة`}
            />
          </div>
        )}

        <DateRangeField
          from={fromDate}
          to={toDate}
          onChange={({ from, to }) => { setFromDate(from); setToDate(to); }}
          className="w-full"
        />

        <div className="relative min-w-0 w-full">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
          <Input
            placeholder={tl('بحث برقم اللوحة…')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ps-9 h-10 rounded-xl bg-card border-border/60"
          />
        </div>

        <Select value={invoiceNumber || '__all__'} onValueChange={(value) => setInvoiceNumber(value === '__all__' ? '' : value)}>
          <SelectTrigger aria-label={tl('تقرير حسب رقم الفاتورة')} className="h-10 w-full min-w-0 rounded-xl bg-card border-border/60">
            <SelectValue placeholder={tl('تقرير برقم الفاتورة')} />
          </SelectTrigger>
          <SelectContent dir="rtl">
            <SelectItem value="__all__">{tl('كل الفواتير')}</SelectItem>
            {invoiceOptions.map(({ invoiceNumber: number, invoiceDate }) => (
              <SelectItem
                key={number}
                value={number}
                textValue={`${number} ${invoiceDate ?? ''}`}
              >
                <span className="inline-flex items-center gap-2">
                  <span className="font-medium" dir="ltr">{number}</span>
                  <span className="text-xs text-muted-foreground" dir="ltr">{invoiceDate ?? tl('بدون تاريخ')}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:col-span-2 2xl:col-span-4">
          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <Button type="button" variant="ghost" size="sm" className="h-10 gap-1.5 shrink-0" onClick={resetFilters}>
                <X size={14} />{' '}{tl('مسح')}
              </Button>
            )}
            <span className="text-xs font-medium text-foreground whitespace-nowrap">
              {tl('{{value}} من {{value2}}', { value: filteredGroups.length.toLocaleString('en-US'), value2: vehicleGroups.length.toLocaleString('en-US') })}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => printReport('combined')} disabled={logsQ.isLoading || filteredGroups.length === 0} className="h-11 gap-1.5 sm:h-10">
              <Printer size={16} aria-hidden />{' '}{tl('طباعة التقارير')}
            </Button>
            <FileActionsMenu
              onExport={exportToExcel}
              disabled={logsQ.isLoading || filteredGroups.length === 0}
              extraMenuItems={
                <>
                  <DropdownMenuItem onClick={() => printReport('combined')} className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer">
                    <FileText size={14} className="text-muted-foreground shrink-0" />
                    <span>{tl('طباعة مجمعة للمركبات')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => printReport('separated')} className="flex flex-row items-center gap-2 text-start justify-start cursor-pointer">
                    <Printer size={14} className="text-muted-foreground shrink-0" />
                    <span>{tl('طباعة كل مركبة في صفحة مستقلة')}</span>
                  </DropdownMenuItem>
                </>
              }
            />
          </div>
        </div>
        </div>
      </div>

      {renderLogsList()}
    </div>
  );
}
