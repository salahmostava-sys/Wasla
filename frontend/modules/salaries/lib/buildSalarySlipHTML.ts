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

// ─── CSS ─────────────────────────────────────────────────────────────────────

const SLIP_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;direction:rtl;font-family:'Tajawal','IBM Plex Sans Arabic',system-ui,sans-serif;font-size:12px;color:#061735;background:#fff;padding:0}
.slip-container{min-height:100vh;display:flex;flex-direction:column;max-width:720px;margin:0 auto;padding:20px;box-sizing:border-box}
.slip-body{flex:1 0 auto}
.badge{display:inline-block;padding:2px 10px;border-radius:12px;font-size:11px;font-weight:700}
.badge-pending{background:#fef9c3;color:#b45309}
.badge-approved{background:#dbeafe;color:#1d4ed8}
.badge-paid{background:#dcfce7;color:#15803d}
.info-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;margin-bottom:12px}
.info-row{display:flex;flex-direction:column}
.info-label{font-size:10px;color:#888;margin-bottom:1px}
.info-value{font-size:12px;font-weight:600;color:#111}
.section-title{font-size:12px;font-weight:800;color:#4f46e5;margin:10px 0 4px;text-transform:uppercase;letter-spacing:.3px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
td,th{padding:6px 8px;border:1px solid #e2e8f0;font-size:11px;text-align:right}
th{background:#f1f5f9;color:#334155;font-weight:700;text-align:center}
.label-cell{background:#f8fafc;font-weight:600;width:55%}
.value-cell{font-weight:700;text-align:center}
.total-row td{background:#eff6ff;font-weight:700;font-size:12px}
.deduction-total td{background:#fff1f2;font-weight:700}
.net-row td{background:#f0fdf4;font-size:15px;font-weight:800}
.risk-banner{margin-bottom:12px;padding:8px 12px;border-radius:6px;font-size:11px;font-weight:700;display:flex;align-items:center;gap:8px}
.risk-underpaid{background:#fff1f2;color:#be123c;border:1px solid #fda4af}
.risk-overpaid{background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd}
.footer-section{margin-top:auto;padding-top:8px}
.signature-box{text-align:center}
.signature-line{width:120px;border-bottom:1px solid #999;display:inline-block;margin-bottom:4px;height:20px}
@media print{
  @page{size:A4 portrait;margin:8mm 10mm}
  html,body{height:100%;padding:0}
  .slip-container{min-height:98vh;max-width:100%;padding:10px 16px;justify-content:space-between;page-break-after:always;page-break-inside:avoid}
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
    <div class="slip-title-block" style="margin-bottom: 14px;">
      <div style="text-align: center; font-size: 18px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">
        راتب شهر ${escapeHtml(employee.month)}
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 8px;">
        <div style="font-size: 14px; font-weight: 700; color: #0f172a;">
          اسم الموظف: <span style="font-weight: 800; color: #1e1b4b;">«${escapeHtml(employee.name)}»</span>
        </div>
        <span class="badge ${STATUS_CLASSES[employee.status] || 'badge-pending'}">${STATUS_LABELS[employee.status] || employee.status}</span>
      </div>
    </div>`;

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
    <div class="info-grid">
      ${infoFields.map(f => `
        <div class="info-row">
          <span class="info-label">${escapeHtml(f.label)}</span>
          <span class="info-value">${fmt(f.value)}</span>
        </div>`).join('')}
    </div>`;
};

const buildPlatformsTable = (platforms: SlipPlatformRow[]): string => {
  if (platforms.length === 0) return '';
  const totalOrders = platforms.reduce((s, p) => s + p.orders, 0);
  const totalSalary = platforms.reduce((s, p) => s + p.salary, 0);

  return `
    <div class="section-title">تفاصيل منصات التوصيل</div>
    <table>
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
    </table>`;
};

const buildEarningsTable = (earningFields: SlipField[], totalFields: SlipField[]): string => {
  if (earningFields.length === 0 && totalFields.length === 0) return '';
  return `
    <div class="section-title">الإضافات والمستحقات</div>
    <table>
      ${earningFields.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'green')}">+ ${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
      ${totalFields.filter(f => !f.key.includes('deduction')).map(f => `
        <tr class="total-row">
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'blue')}">${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table>`;
};

const buildDeductionsTable = (deductionFields: SlipField[], totalFields: SlipField[]): string => {
  if (deductionFields.length === 0) return '';
  return `
    <div class="section-title">المستقطعات</div>
    <table>
      ${deductionFields.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'red')}">${typeof f.value === 'number' && f.value > 0 ? `- ${fmt(f.value)} ر.س` : fmt(f.value)}</td>
        </tr>`).join('')}
      ${totalFields.filter(f => f.key.includes('deduction')).map(f => `
        <tr class="deduction-total">
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'red')}">- ${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table>`;
};

const buildNetTable = (netFields: SlipField[]): string => {
  if (netFields.length === 0) return '';
  return `
    <div class="section-title">الصافي</div>
    <table>
      ${netFields.map(f => `
        <tr class="net-row">
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color || 'green')}">${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table>`;
};

const buildMiscTable = (miscTotals: SlipField[]): string => {
  if (miscTotals.length === 0) return '';
  return `
    <table>
      ${miscTotals.map(f => `
        <tr>
          <td class="label-cell">${escapeHtml(f.label)}</td>
          <td class="value-cell" style="${colorStyle(f.color)}">${fmt(f.value)} ر.س</td>
        </tr>`).join('')}
    </table>`;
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
    ? allFields.filter((field) => selectedColumns.includes(field.key))
    : allFields;

  const infoFields = fields.filter(f => f.type === 'info');
  const earningFields = fields.filter(f => f.type === 'earning');
  const deductionFields = fields.filter(f => f.type === 'deduction');
  const totalFields = fields.filter(f => f.type === 'total');
  const netFields = fields.filter(f => f.type === 'net');
  const miscTotals = totalFields.filter(f => !f.key.includes('earning') && !f.key.includes('deduction'));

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
