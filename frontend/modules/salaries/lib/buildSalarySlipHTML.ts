/**
 * buildSalarySlipHTML — Dynamic HTML invoice generator.
 *
 * All rows are generated via map() from SlipField[].
 * No hardcoded fields inside HTML. Supports RTL Arabic layout.
 * Output is a standalone HTML string suitable for iframe, print, and PDF export.
 */

import { formatStandardDateTime } from '@shared/lib/formatters';

import DOMPurify, { type Config } from 'dompurify';
import { escapeHtml } from '@shared/lib/security';
import { buildCompanyFooterHtml, buildCompanyHeaderHtml, type CompanyBranding } from '@shared/lib/documentBranding';

// Restrictive allowlist: allow img for company logo
const SANITIZE_CONFIG: Config = {
  ALLOWED_TAGS: ['div', 'span', 'h1', 'h2', 'h3', 'p', 'br', 'strong', 'em', 'small', 'table', 'tr', 'td', 'th', 'img'],
  ALLOWED_ATTR: ['class', 'alt', 'src', 'style'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick'],
  ALLOW_DATA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};

export const renderSalarySlipTemplateSection = (
  html?: string,
  section: 'header' | 'footer' = 'header',
  logoUrl?: string | null,
): string => {
  if (!html) return '';
  const trimmed = html.trim();
  if (!trimmed) return '';

  const hasHtmlTags = /<[a-z][\s\S]*>/i.test(trimmed);
  if (hasHtmlTags) {
    const content = String(DOMPurify.sanitize(trimmed, SANITIZE_CONFIG));
    return `<div class="custom-template-block custom-template-${section}">${content}</div>`;
  }

  if (section === 'footer') {
    const lines = trimmed.split('\n').map(l => escapeHtml(l.trim())).filter(Boolean).join('<br/>');
    return `
      <div class="custom-template-block custom-template-footer" style="
        text-align: center;
        border-top: 1px solid #e2e8f0;
        padding-top: 10px;
        margin-top: auto;
        font-size: 11px;
        line-height: 1.6;
        color: #475569;
        font-weight: 500;
      ">
        ${lines}
      </div>`;
  }

  // Header plain text processing: 3-column layout (Right: Arabic | Center: Logo | Left: English)
  const rawLines = trimmed.split('\n').map(l => l.trim()).filter(Boolean);
  const arabicLines: string[] = [];
  const englishLines: string[] = [];

  rawLines.forEach(line => {
    const hasArabic = /[\u0600-\u06FF]/.test(line);
    const hasEnglish = /[a-zA-Z]/.test(line);
    if (hasArabic) {
      arabicLines.push(escapeHtml(line));
    } else if (hasEnglish) {
      englishLines.push(escapeHtml(line));
    } else {
      if (englishLines.length > 0 && arabicLines.length > 0) {
        englishLines.push(escapeHtml(line));
      } else {
        arabicLines.push(escapeHtml(line));
      }
    }
  });

  const logoHtml = logoUrl
    ? `<div style="flex:0 0 auto;text-align:center;max-width:150px;padding:0 8px;display:flex;align-items:center;justify-content:center;">
         <img src="${escapeHtml(logoUrl)}" alt="Logo" style="max-height:65px;max-width:140px;object-fit:contain;" />
       </div>`
    : '';

  const firstLine = (l: string) => `<div style="font-size:16px;font-weight:800;color:#0f172a;line-height:1.3;">${l}</div>`;
  const metaLineDiv = (l: string) => `<div style="font-size:11px;color:#334155;line-height:1.6;">${l}</div>`;
  const renderLines = (lines: string[]) => lines.map((l, i) => i === 0 ? firstLine(l) : metaLineDiv(l)).join('');

  const rightHtml = arabicLines.length > 0
    ? `<div style="flex:1;text-align:right;direction:rtl;">${renderLines(arabicLines)}</div>`
    : '<div style="flex:1;"></div>';

  const leftHtml = englishLines.length > 0
    ? `<div style="flex:1;text-align:left;direction:ltr;">${renderLines(englishLines)}</div>`
    : '<div style="flex:1;"></div>';

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
      ${rightHtml}
      ${logoHtml}
      ${leftHtml}
    </div>`;
};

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
  /** Template overrides from database. */
  template?: {
    header_html?: string;
    footer_html?: string;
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
  blue: '#1f54ad',
  orange: '#ea580c',
};

const TEMPLATE_COLUMN_ALIASES: Record<string, string> = {
  baseSalary: 'platformTotal',
  advanceDeduction: 'advanceInstallment',
};

// ─── CSS ─────────────────────────────────────────────────────────────────────

const SLIP_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
html,body{min-height:100%;direction:rtl;font-family:'Tajawal','IBM Plex Sans Arabic',system-ui,sans-serif;font-size:12px;color:#172033;background:#edf2f7;padding:0}
.slip-container{min-height:100vh;display:flex;flex-direction:column;max-width:760px;margin:0 auto;padding:28px 32px 24px;background:#fff;box-shadow:0 18px 55px rgba(15,23,42,.08)}
.slip-body{flex:1 0 auto}
.document-heading{margin:4px 0 18px;padding:15px 18px 16px;border:1px solid #dbe4ee;border-right:4px solid #0f766e;background:linear-gradient(90deg,#fff 0%,#f8fbfc 100%)}
.document-heading-row{position:relative;display:block;text-align:center;padding:0 68px}
.document-kicker{display:block;margin-bottom:3px;color:#0f766e;font-size:9px;font-weight:800;letter-spacing:1.6px}
.document-title{color:#0f172a;font-size:21px;font-weight:900;line-height:1.25;letter-spacing:-.25px;text-align:center}
.employee-identity{margin-top:7px;display:flex;align-items:baseline;justify-content:center;gap:7px;color:#475569}
.employee-identity-label{font-size:10px;font-weight:600}
.employee-name{color:#0f172a;font-size:14px;font-weight:800}
.badge{display:inline-flex;align-items:center;padding:5px 10px;border-radius:4px;font-size:10px;font-weight:800;border:1px solid transparent}
.document-heading-row>.badge{position:absolute;top:2px;left:0}
.badge-pending{background:#fffbeb;color:#a16207;border-color:#fde68a}
.badge-approved{background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe}
.badge-paid{background:#ecfdf5;color:#047857;border-color:#a7f3d0}
.info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;margin-bottom:18px;border:1px solid #dbe4ee;border-radius:6px;overflow:hidden;background:#fff}
.info-row{min-height:55px;padding:10px 12px;border-left:1px solid #e7edf3;border-bottom:1px solid #e7edf3;display:flex;flex-direction:column;justify-content:center}
.info-row:nth-child(3n){border-left:0}
.info-label{font-size:9px;color:#7b8798;margin-bottom:3px;font-weight:600}
.info-value{font-size:11px;font-weight:700;color:#172033;font-variant-numeric:tabular-nums}
.slip-section{margin:0 0 17px}
.section-title{display:flex;align-items:center;gap:9px;font-size:11px;font-weight:800;color:#1e293b;margin:0 0 7px}
.section-title:before{content:'';width:4px;height:15px;background:#0f766e;border-radius:1px}
.table-shell{overflow:hidden;border:1px solid #dbe4ee;border-radius:6px}
table{width:100%;border-collapse:collapse}
td,th{padding:7px 10px;border-left:1px solid #e7edf3;border-bottom:1px solid #e7edf3;font-size:10.5px;text-align:right}
tr:last-child td{border-bottom:0}
td:last-child,th:last-child{border-left:0}
th{background:#f3f7f9;color:#526174;font-weight:800;text-align:center}
.label-cell{background:#fbfcfd;font-weight:600;width:55%}
.value-cell{font-weight:700;text-align:center}
.total-row td{background:#eef6f6;color:#134e4a;font-weight:800;font-size:11px}
.deduction-total td{background:#fff5f5;font-weight:800}
.net-summary{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:4px;padding:14px 18px;background:#123c3a;color:#fff;border-radius:6px}
.net-summary-label{font-size:11px;font-weight:700;color:#ccfbf1}
.net-summary-value{font-size:21px;font-weight:900;letter-spacing:-.3px;font-variant-numeric:tabular-nums}
.misc-table{margin-top:8px}
.risk-banner{margin-bottom:12px;padding:8px 12px;border-radius:6px;font-size:11px;font-weight:700;display:flex;align-items:center;gap:8px}
.risk-underpaid{background:#fff1f2;color:#be123c;border:1px solid #fda4af}
.risk-overpaid{background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd}
.footer-section{margin-top:auto;padding-top:16px}
.signature-box{text-align:center}
.signature-line{width:120px;border-bottom:1px solid #999;display:inline-block;margin-bottom:4px;height:20px}
@media print{
  @page{size:A4 portrait;margin:8mm 10mm}
  html,body{height:100%;padding:0;background:#fff}
  .slip-container{min-height:98vh;max-width:100%;padding:10px 16px;box-shadow:none;justify-content:space-between;page-break-after:always;page-break-inside:avoid}
  .no-print{display:none!important}
}
`.trim();

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmt = (n: number | string): string => {
  if (typeof n === 'number') return n.toLocaleString('en-US');
  return escapeHtml(String(n));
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
  templateHeader?: string,
  branding?: CompanyBranding,
): string => {
  let topHeaderHtml = '';
  if (templateHeader && templateHeader.trim()) {
    topHeaderHtml = renderSalarySlipTemplateSection(templateHeader, 'header', branding?.logoUrl);
  } else if (branding) {
    topHeaderHtml = buildCompanyHeaderHtml(branding);
  } else {
    topHeaderHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
        <div style="font-size:16px;font-weight:800;color:#0f172a;">${escapeHtml(employee.companyName || projectName || 'شركة مهمة التوصيل')}</div>
        <div style="font-size:12px;color:#64748b;">Wasla Logistics</div>
      </div>`;
  }

  const subHeaderHtml = `
    <header class="document-heading">
      <div class="document-heading-row">
        <div>
          <span class="document-kicker">بيان المستحقات الشهرية</span>
          <h1 class="document-title">راتب شهر ${escapeHtml(employee.month)}</h1>
          <div class="employee-identity">
            <span class="employee-identity-label">الموظف</span>
            <strong class="employee-name">${escapeHtml(employee.name)}</strong>
          </div>
        </div>
        <span class="badge ${STATUS_CLASSES[employee.status] || 'badge-pending'}">${STATUS_LABELS[employee.status] || employee.status}</span>
      </div>
    </header>`;

  return `${topHeaderHtml}${subHeaderHtml}`;
};

const buildRiskBanner = (analysis?: BuildSalarySlipOptions['analysis']): string => {
  if (!analysis || analysis.risk === 'normal') return '';
  const riskLabel = analysis.risk === 'underpaid' ? 'تنبيه: ملاحظة انخفاض في المستحقات' : 'تنبيه: ملاحظة زيادة في المستحقات';
  const riskClass = analysis.risk === 'underpaid' ? 'risk-underpaid' : 'risk-overpaid';
  return `<div class="risk-banner ${riskClass}">
    <span>⚠️</span>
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
          <span class="info-value">${fmt(f.value)}</span>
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

const buildEarningsTable = (earningFields: SlipField[], totalFields: SlipField[]): string => {
  if (earningFields.length === 0 && totalFields.length === 0) return '';
  return `
    <section class="slip-section">
    <div class="section-title">الإضافات والمستحقات</div>
    <div class="table-shell"><table>
      ${earningFields.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'green')}">+ ${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
      ${totalFields.filter(f => !keyIncludes(f, 'deduction')).map(f => `
        <tr class="total-row">
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'blue')}">${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table></div></section>`;
};

const buildDeductionsTable = (deductionFields: SlipField[], totalFields: SlipField[]): string => {
  if (deductionFields.length === 0) return '';
  return `
    <section class="slip-section">
    <div class="section-title">المستقطعات</div>
    <div class="table-shell"><table>
      ${deductionFields.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'red')}">${typeof f.value === 'number' && f.value > 0 ? `- ${fmt(f.value)} ر.س` : fmt(f.value)}</td>
        </tr>`).join('')}
      ${totalFields.filter(f => keyIncludes(f, 'deduction')).map(f => `
        <tr class="deduction-total">
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'red')}">- ${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table></div></section>`;
};

const buildNetTable = (netFields: SlipField[]): string => {
  if (netFields.length === 0) return '';
  return netFields.map(f => `
    <section class="net-summary">
      <span class="net-summary-label">${escapeHtml(f.label)}</span>
      <strong class="net-summary-value">${fmt(f.value)} ر.س</strong>
    </section>`).join('');
};

const buildMiscTable = (miscTotals: SlipField[]): string => {
  if (miscTotals.length === 0) return '';
  return `
    <div class="table-shell misc-table"><table>
      ${miscTotals.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color)}">${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table></div>`;
};

const buildFooter = (templateFooter?: string, branding?: CompanyBranding): string => {
  const standardSignatures = `
    <div class="footer-signatures" style="display:flex;justify-content:space-between;margin-top:20px;margin-bottom:10px;font-size:11px;color:#555;">
      <div class="signature-box" style="text-align:center;">
        <div class="signature-line" style="width:120px;border-bottom:1px solid #999;display:inline-block;margin-bottom:4px;height:20px;"></div>
        <div>توقيع المندوب</div>
      </div>
      <div class="signature-box" style="text-align:center;">
        <div class="signature-line" style="width:120px;border-bottom:1px solid #999;display:inline-block;margin-bottom:4px;height:20px;"></div>
        <div>اعتماد الإدارة</div>
      </div>
      <div>التاريخ: ${formatStandardDateTime()}</div>
    </div>`;

  let addressFooter = '';
  if (templateFooter && templateFooter.trim()) {
    addressFooter = renderSalarySlipTemplateSection(templateFooter, 'footer');
  } else if (branding && branding.address) {
    addressFooter = buildCompanyFooterHtml(branding);
  }

  return `<div class="footer-section">
    ${standardSignatures}
    ${addressFooter}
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
  const miscTotals = totalFields.filter(f => !keyIncludes(f, 'earning') && !keyIncludes(f, 'deduction'));

  // ── Full Document ─────────────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>كشف راتب — ${escapeHtml(employee.name)}</title>
  <style>${SLIP_CSS}</style>
</head>
<body>
  <div class="slip-container">
    <div class="slip-body">
      ${buildHeader(employee, projectName, template?.header_html, branding)}
      ${buildRiskBanner(analysis)}
      ${buildInfoGrid(infoFields)}
      ${!selectedColumns || selectedColumns.includes('orders') || selectedColumns.includes('platformTotal') ? buildPlatformsTable(platforms) : ''}
      ${buildEarningsTable(earningFields, totalFields)}
      ${buildDeductionsTable(deductionFields, totalFields)}
      ${buildNetTable(netFields)}
      ${buildMiscTable(miscTotals)}
    </div>
    ${buildFooter(template?.footer_html, branding)}
  </div>
</body>
</html>`;
}
