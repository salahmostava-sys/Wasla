import type { TFunction } from 'i18next';
import { format } from 'date-fns';
import { formatStandardDateTime } from '@shared/lib/formatters';
import { escapeHtml } from '@shared/lib/security';
import { printHtmlDocument, buildPrintCss } from '@shared/lib/printing';
import { downloadAoaWorkbook, downloadJsonWorkbook } from '@shared/lib/xlsx';
import type { Alert } from '@shared/lib/alertsBuilder';
import {
  formatAlertDate,
  getAlertCost,
  getAlertTypeLabel,
  getSeverityLabel,
  getSeverityPrintColor,
  getWorkflowLabel,
  getWorkflowStatus,
  workflowSummaryLine,
} from '@modules/alerts/lib/alertsViewModel';

/** أعمدة التقرير والتصدير — مترجمة مرة واحدة لتبقى الطباعة وExcel والقالب على نفس الترتيب والتسمية. */
function reportColumns(t: TFunction): string[] {
  return [
    t('alertColType'),
    t('alertColEntity'),
    t('alertCommercialRecordLabel'),
    t('alertColDueDate'),
    t('alertColDaysLeft'),
    t('alertColSeverity'),
  ];
}

export function printAlertsReport(visibleAlerts: readonly Alert[], t: TFunction, isRTL: boolean): void {
  const rows = visibleAlerts.map(a => `<tr><td>${escapeHtml(getAlertTypeLabel(a.type))}</td><td>${escapeHtml(a.entityName)}</td><td>${escapeHtml(a.commercialRecordName || '—')}</td><td>${escapeHtml(formatAlertDate(a.dueDate))}</td><td style="text-align:center">${escapeHtml(String(a.daysLeft ?? '—'))}</td><td style="text-align:center;font-weight:700;color:${getSeverityPrintColor(a.severity)}">${escapeHtml(getSeverityLabel(a.severity))}</td></tr>`).join('');
  const headers = reportColumns(t).map((label) => `<th>${escapeHtml(label)}</th>`).join('');
  // الاتجاه يتبع لغة الواجهة — المستند المطبوع منفصل عن الصفحة ولا يرث dir منها.
  const dir = isRTL ? 'rtl' : 'ltr';
  printHtmlDocument({
    title: t('alertsPrintTitle'),
    css: buildPrintCss({ dir }),
    bodyHtml: `<h2>${escapeHtml(t('alertsPrintHeading'))}</h2><p class="sub">${escapeHtml(t('alertsPrintSubtitle', { count: visibleAlerts.length, date: formatStandardDateTime(new Date()) }))}</p><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`,
    printDelayMs: 500,
  });
}

export async function exportAlertsWorkbook(visibleAlerts: readonly Alert[], t: TFunction): Promise<void> {
  const rows = visibleAlerts.map(a => ({
    [t('alertColSeverity')]: getSeverityLabel(a.severity),
    [t('alertColType')]: getAlertTypeLabel(a.type),
    [t('alertColEntity')]: a.entityName,
    [t('alertCommercialRecordLabel')]: a.commercialRecordName ?? '',
    [t('alertColDueDate')]: a.dueDate,
    [t('alertColDaysLeft')]: a.daysLeft,
    [t('alertColWorkflow')]: getWorkflowLabel(getWorkflowStatus(a)),
    [t('assignee')]: a.assignedName || t('unassigned'),
    [t('alertColEstimatedCost')]: getAlertCost(a) ?? '',
    [t('followUpNote')]: a.resolutionNote ?? '',
  }));
  await downloadJsonWorkbook(rows, {
    sheetName: t('alertsSheetName'),
    fileName: t('alertsExportFileName', { date: format(new Date(), 'yyyy-MM-dd') }),
  });
}

export async function downloadAlertsTemplate(visibleAlerts: readonly Alert[], t: TFunction): Promise<void> {
  const rows = visibleAlerts.map((alert) => [
    getAlertTypeLabel(alert.type),
    alert.entityName,
    alert.commercialRecordName ?? '',
    alert.dueDate,
    alert.daysLeft,
    getSeverityLabel(alert.severity),
  ]);
  await downloadAoaWorkbook([reportColumns(t), ...rows], {
    sheetName: t('alertsTemplateSheet'),
    fileName: 'template_alerts.xlsx',
  });
}

/**
 * ملخص المتابعة المنسوخ للحافظة — من القائمة المفروزة بالأولوية كالتصدير والطباعة؛ القصّ على 50
 * من ترتيب غير مفروز كان يعطي أول خمسين عشوائياً لا أعلى خمسين أولوية.
 */
export function buildAlertsWorkflowSummary(visibleAlerts: readonly Alert[], t: TFunction): string {
  const summarised = visibleAlerts.slice(0, 50);
  const lines = summarised.map(workflowSummaryLine);
  const remaining = visibleAlerts.length - summarised.length;
  const footer = remaining > 0 ? `\n${t('alertsSummaryMore', { count: remaining })}` : '';
  const header = t('alertsSummaryHeader', { count: visibleAlerts.length });
  return `${header}\n${lines.join('\n')}${footer}`;
}
