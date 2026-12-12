/**
 * buildSalarySlipHTML — Dynamic HTML invoice generator.
 *
 * All rows are generated via map() from SlipField[].
 * No hardcoded fields inside HTML. Supports RTL Arabic layout.
 * Output is a standalone HTML string suitable for iframe, print, and PDF export.
 */

// ui-audit-ignore-file inter-for-text -- standalone print document; it cannot load index.css, and Inter Tight is applied to amount cells only

import { formatStandardDateTime } from '@shared/lib/formatters';
import { PRINT_FONT_STYLESHEET_HREF } from '@shared/lib/printing';

import { escapeHtml } from '@shared/lib/security';
import { buildCompanyFooterHtml, buildCompanyHeaderHtml, tradeRegisterToBranding, type CompanyBranding } from '@shared/lib/documentBranding';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SlipField {
  key: string;
  label: string;
  value: string | number;
  type: 'info' | 'earning' | 'deduction' | 'total' | 'net';
  /** Optional color hint for the value cell. */
  color?: 'green' | 'red' | 'blue' | 'orange';
}

export interface SlipPlatformRow {
  name: string;
  orders: number;
  salary: number;
}

export interface SlipEmployeeInfo {
  name: string;
  nationalId: string;
  jobTitle: string;
  city: string;
  month: string;
  status: 'pending' | 'approved' | 'paid';
  paymentMethod: string;
  phone?: string | null;
  bankAccount?: string | null;
  companyName?: string;
}

export interface BuildSalarySlipOptions {
  employee: SlipEmployeeInfo;
  fields: SlipField[];
  platforms: SlipPlatformRow[];
  /** Optional project name for header branding. */
  projectName?: string;
  /** Company branding (bilingual official header + footer address). */
  branding?: CompanyBranding;
  /** Selected slip columns from database settings. */
  template?: {
    selected_columns?: string[];
  };
  /** AI Analysis results for UI highlighting. */
  analysis?: {
    expected_salary: number;
    risk: 'underpaid' | 'normal' | 'overpaid';
    diff_percent: number;
  };
}

// ─── Constants ───────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  pending: 'معلّق',
  approved: 'معتمد',
  paid: 'مصروف',
};

const STATUS_CLASSES: Record<string, string> = {
  pending: 'badge-pending',
  approved: 'badge-approved',
  paid: 'badge-paid',
};

const COLOR_MAP: Record<string, string> = {
  green: '#16a34a',
  red: '#dc2626',
  blue: '#1e40af',
  orange: '#ea580c',
};

const TEMPLATE_COLUMN_ALIASES: Record<string, string> = {
  baseSalary: 'platformTotal',
  advanceDeduction: 'advanceInstallment',
};

// ─── CSS ─────────────────────────────────────────────────────────────────────

const SLIP_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{min-height:100%;direction:rtl;font-family:'Alexandria',system-ui,sans-serif;font-size:12px;line-height:1.55;color:#151716;background:#f2f5f3}
.slip-container{min-height:100vh;display:flex;flex-direction:column;max-width:760px;margin:0 auto;padding:24px clamp(12px,4vw,32px);background:#fff}
.slip-body{flex:1 0 auto}
.document-heading{margin:0 0 16px;padding:12px 0;border-bottom:1px solid #eaeae8}
.document-heading-row{display:grid;grid-template-columns:1fr minmax(0,4fr) 1fr;align-items:start;gap:8px;text-align:center}
.document-heading-row>div{grid-column:2;min-width:0}
.document-title{color:#151716;font-size:19px;font-weight:700;line-height:1.45;text-align:center;overflow-wrap:anywhere}
.employee-identity{margin-top:5px;display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:2px 7px;color:#5c6660}
.employee-identity-label{font-size:11px;font-weight:500}
.employee-name{color:#151716;font-size:13px;font-weight:700;overflow-wrap:anywhere}
.badge{display:inline-flex;align-items:center;padding:5px 10px;border-radius:4px;font-size:10px;font-weight:800;border:1px solid transparent}
.document-heading-row>.badge{justify-self:end}
.badge-pending{background:#fffbeb;color:#a16207;border-color:#fde68a}
.badge-approved{background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe}
.badge-paid{background:#ecfdf5;color:#047857;border-color:#a7f3d0}
.info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;margin-bottom:18px;border:1px solid #dbe4ee;border-radius:6px;overflow:hidden;background:#fff}
.info-row{min-height:55px;padding:10px 12px;border-left:1px solid #e7edf3;border-bottom:1px solid #e7edf3;display:flex;flex-direction:column;justify-content:center}
.info-row:nth-child(3n){border-left:0}
.info-label{font-size:10px;color:#7b8798;margin-bottom:3px;font-weight:600}
.info-value{font-size:11px;font-weight:700;color:#151716;overflow-wrap:anywhere}
.slip-section{margin:0 0 17px}
.section-title{font-size:12px;font-weight:700;color:#151716;margin:0 0 5px}
.table-shell{overflow:hidden;border:1px solid #dbe4ee;border-radius:6px}
table{width:100%;border-collapse:collapse}
td,th{padding:6px 9px;border-inline-end:1px solid #eaeae8;border-bottom:1px solid #eaeae8;font-size:11px;text-align:start;overflow-wrap:anywhere}
tr:last-child td{border-bottom:0}
td:last-child,th:last-child{border-inline-end:0}
th{background:#f0f2f1;color:#425049;font-weight:700}
th:not(:first-child){text-align:center}
.value-cell{font-weight:600;text-align:center}
.value-cell,.amount-field dd,.net-summary-value{font-family:'Inter Tight','Alexandria',system-ui,sans-serif;font-variant-numeric:tabular-nums}
.total-row td{background:#eef6f6;color:#134e4a;font-weight:800;font-size:11px}
.amount-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.amount-field{min-width:0;display:flex;flex-direction:column;gap:4px;justify-content:space-between;padding:7px 10px;border:1px solid #eaeae8;border-radius:6px;overflow-wrap:anywhere;break-inside:avoid}
.amount-field dt{font-size:11px;color:#5c6660}
.amount-field dd{font-size:13px;font-weight:700}
.amount-field-total{background:#f0f2f1}
.net-summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-top:12px;padding:10px 14px;background:#e8f4ea;color:#0d6b0a;border:1px solid #d3e7d7;border-radius:8px}
.net-summary-label{font-size:12px;font-weight:700}
.net-summary-value{font-size:20px;font-weight:800}
.risk-banner{margin-bottom:12px;padding:8px 12px;border-radius:6px;font-size:11px;font-weight:700;display:flex;align-items:center;gap:8px}
.risk-underpaid{background:#fff1f2;color:#be123c;border:1px solid #fda4af}
.risk-overpaid{background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd}
.footer-section{margin-top:auto;padding-top:16px;break-inside:avoid}
.footer-signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:12px;margin-bottom:10px;text-align:center;font-size:11px;color:#5c6660}
.signature-box{text-align:center}
.signature-line{width:min(100%,120px);border-bottom:1px solid #818b84;display:inline-block;margin-bottom:4px;height:20px}
@media screen and (max-width:420px){
  .document-heading-row{grid-template-columns:minmax(0,1fr)}
  .document-heading-row>div{grid-column:1}
  .document-heading-row>.badge{justify-self:center}
  .info-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .amount-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .info-row:nth-child(3n){border-left:1px solid #e7edf3}
  .info-row:nth-child(2n){border-left:0}
  .footer-signatures{grid-template-columns:repeat(2,minmax(0,1fr))}
  .footer-signatures>div:last-child{grid-column:1/-1}
}
@media print{
  @page{size:A4 portrait;margin:8mm 10mm}
  html,body{min-height:0;background:#fff;print-color-adjust:exact}
  .slip-container{min-height:0;max-width:100%;padding:0}
  .document-heading,.net-summary,tr{break-inside:avoid}
  .section-title{break-after:avoid}
  .table-shell{overflow:visible}
  .no-print{display:none!important}
}
`.trim();

// ─── Helpers ─────────────────────────────────────────────────────────────────

const formatSlipValue = (rawValue: number | string): string => {
  if (typeof rawValue === 'number') return rawValue.toLocaleString('en-US');
  return escapeHtml(String(rawValue));
};

const colorStyle = (color?: string): string => {
  if (!color) return '';
  const c = COLOR_MAP[color];
  return c ? `color:${c}` : '';
};

const keyIncludes = (field: SlipField, term: string): boolean =>
  field.key.toLocaleLowerCase('en-US').includes(term);

// ─── Section Builders ────────────────────────────────────────────────────────

const buildHeader = (
  employee: SlipEmployeeInfo,
  projectName?: string,
  branding?: CompanyBranding,
): string => {
  const topHeaderHtml = buildCompanyHeaderHtml(branding ?? tradeRegisterToBranding({
    name: employee.companyName || projectName || '',
  }));

  const subHeaderHtml = `
    <header class="document-heading">
      <div class="document-heading-row">
        <div>
          <h1 class="document-title">راتب شهر ${escapeHtml(employee.month)}</h1>
          <div class="employee-identity">
            <span class="employee-identity-label">الموظف</span>
            <strong class="employee-name">${escapeHtml(employee.name)}</strong>
          </div>
        </div>
        <span class="badge ${STATUS_CLASSES[employee.status] || 'badge-pending'}">${STATUS_LABELS[employee.status] || escapeHtml(employee.status)}</span>
      </div>
    </header>`;

  return `${topHeaderHtml}${subHeaderHtml}`;
};

const buildRiskBanner = (analysis?: BuildSalarySlipOptions['analysis']): string => {
  if (!analysis || analysis.risk === 'normal') return '';
  const riskLabel = analysis.risk === 'underpaid' ? 'تنبيه: ملاحظة انخفاض في المستحقات' : 'تنبيه: ملاحظة زيادة في المستحقات';
  const riskClass = analysis.risk === 'underpaid' ? 'risk-underpaid' : 'risk-overpaid';
  return `<div class="risk-banner ${riskClass}">
    <span>${riskLabel} (${analysis.diff_percent}%) — الراتب المتوقع: ${analysis.expected_salary} ر.س</span>
  </div>`;
};

const buildInfoGrid = (infoFields: SlipField[]): string => {
  if (infoFields.length === 0) return '';
  return `
    <section class="info-grid" aria-label="بيانات الموظف">
      ${infoFields.map(f => `
        <div class="info-row">
          <span class="info-label">${escapeHtml(f.label)}</span>
          <span class="info-value">${formatSlipValue(f.value)}</span>
        </div>`).join('')}
    </section>`;
};

const buildPlatformsTable = (platforms: SlipPlatformRow[]): string => {
  if (platforms.length === 0) return '';
  const totalOrders = platforms.reduce((s, p) => s + p.orders, 0);
  const totalSalary = platforms.reduce((s, p) => s + p.salary, 0);

  return `
    <section class="slip-section">
    <div class="section-title">تفاصيل منصات التوصيل</div>
    <div class="table-shell"><table>
      <thead>
        <tr>
          <th>اسم المنصة</th>
          <th>عدد الطلبات</th>
          <th>مستحقات المنصة</th>
        </tr>
      </thead>
      <tbody>
        ${platforms.map(p => `
          <tr>
            <td>${escapeHtml(p.name)}</td>
            <td class="value-cell">${p.orders.toLocaleString('en-US')}</td>
            <td class="value-cell">${p.salary.toLocaleString('en-US')} ر.س</td>
          </tr>`).join('')}
        <tr class="total-row">
          <td>الإجمالي</td>
          <td class="value-cell">${totalOrders.toLocaleString('en-US')}</td>
          <td class="value-cell">${totalSalary.toLocaleString('en-US')} ر.س</td>
        </tr>
      </tbody>
    </table></div></section>`;
};

type AmountSectionKind = 'earnings' | 'deductions' | 'summary';

const formatAmountField = (field: SlipField, kind: AmountSectionKind): string => {
  const isTotal = field.type === 'total';
  const isDeduction = kind === 'deductions';
  const prefix = isDeduction ? '- ' : field.type === 'earning' ? '+ ' : '';
  const showSignedAmount = !isDeduction || isTotal || (typeof field.value === 'number' && field.value > 0);
  const formattedAmount = showSignedAmount ? `${prefix}${formatSlipValue(field.value)} ر.س` : formatSlipValue(field.value);
  const color = field.color ?? (isDeduction ? 'red' : field.type === 'earning' ? 'green' : undefined);
  return `<div class="amount-field${isTotal ? ' amount-field-total' : ''}">
            <dt>${escapeHtml(field.label)}</dt>
            <dd style="${colorStyle(color)}"><bdi dir="ltr">${formattedAmount}</bdi></dd>
          </div>`;
};

const buildAmountSection = (title: string, fields: SlipField[], kind: AmountSectionKind): string => {
  if (fields.length === 0) return '';
  return `
    <section class="slip-section">
      <h2 class="section-title">${escapeHtml(title)}</h2>
      <dl class="amount-grid">
        ${fields.map((field) => formatAmountField(field, kind)).join('')}
      </dl>
    </section>`;
};

const buildNetTable = (netFields: SlipField[]): string => {
  if (netFields.length === 0) return '';
  return netFields.map(f => `
    <section class="net-summary">
      <span class="net-summary-label">${escapeHtml(f.label)}</span>
      <strong class="net-summary-value">${formatSlipValue(f.value)} ر.س</strong>
    </section>`).join('');
};

const buildFooter = (branding?: CompanyBranding): string => {
  const standardSignatures = `
    <div class="footer-signatures">
      <div class="signature-box">
        <div class="signature-line"></div>
        <div>توقيع المندوب</div>
      </div>
      <div class="signature-box">
        <div class="signature-line"></div>
        <div>اعتماد الإدارة</div>
      </div>
      <div>التاريخ: ${formatStandardDateTime()}</div>
    </div>`;

  return `<div class="footer-section">
    ${standardSignatures}
    ${branding ? buildCompanyFooterHtml(branding) : ''}
  </div>`;
};

// ─── Builder ─────────────────────────────────────────────────────────────────

export function buildSalarySlipHTML(options: BuildSalarySlipOptions): string {
  const { employee, fields: allFields, platforms, projectName, branding, template, analysis } = options;

  // Filter fields based on template selection if provided
  const selectedColumns = template?.selected_columns;
  const fields = selectedColumns
    ? allFields.filter((field) => selectedColumns.includes(field.key)
      || selectedColumns.includes(TEMPLATE_COLUMN_ALIASES[field.key]))
    : allFields;

  const headerFieldKeys = new Set(['name', 'month', 'status']);
  const infoFields = fields.filter(f => f.type === 'info' && !headerFieldKeys.has(f.key));
  const earningFields = fields.filter(f => f.type === 'earning');
  const deductionFields = fields.filter(f => f.type === 'deduction');
  const totalFields = fields.filter(f => f.type === 'total');
  const netFields = fields.filter(f => f.type === 'net');
  const earningTotals = totalFields.filter(f => keyIncludes(f, 'earning') || f.key === 'platformTotal');
  const deductionTotals = totalFields.filter(f => keyIncludes(f, 'deduction'));
  const miscTotals = totalFields.filter(f => !earningTotals.includes(f) && !deductionTotals.includes(f));

  // ── Full Document ─────────────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>كشف راتب — ${escapeHtml(employee.name)}</title>
  <link rel="stylesheet" href="${escapeHtml(PRINT_FONT_STYLESHEET_HREF)}">
  <style>${SLIP_CSS}</style>
</head>
<body>
  <div class="slip-container">
    <div class="slip-body">
      ${buildHeader(employee, projectName, branding)}
      ${buildRiskBanner(analysis)}
      ${buildInfoGrid(infoFields)}
      ${!selectedColumns || selectedColumns.includes('orders') || selectedColumns.includes('platformTotal') ? buildPlatformsTable(platforms) : ''}
      ${buildAmountSection('الإضافات والمستحقات', [...earningFields, ...earningTotals], 'earnings')}
      ${buildAmountSection('المستقطعات', [...deductionFields, ...deductionTotals], 'deductions')}
      ${buildAmountSection('الصرف والتحويل', miscTotals, 'summary')}
      ${buildNetTable(netFields)}
    </div>
    ${buildFooter(branding)}
  </div>
</body>
</html>`;
}
