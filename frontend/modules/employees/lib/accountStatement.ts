import { escapeHtml } from '@shared/lib/security';
import { formatCurrency } from '@shared/lib/formatters';
import { printHtmlDocument } from '@shared/lib/printing';
import type { Advance, Employee, SalaryRecord } from '@modules/employees/components/profile/employeeProfile.types';
import { advanceRemaining } from './advanceRemaining';

/** Translated copy for the statement, passed in so the builder stays i18n-free. */
export interface AccountStatementLabels {
  title: string;
  salaries: string;
  advances: string;
  month: string;
  net: string;
  amount: string;
  remaining: string;
  date: string;
  empty: string;
}

export interface AccountStatementInput {
  employee: Employee;
  salaries: SalaryRecord[];
  advances: Advance[];
  labels: AccountStatementLabels;
  dir: 'rtl' | 'ltr';
}

const cell = (value: unknown) => `<td>${escapeHtml(value)}</td>`;

function section(heading: string, columns: string[], rows: string[], empty: string): string {
  const head = columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('');
  const body = rows.length > 0
    ? rows.join('')
    : `<tr><td class="empty" colspan="${columns.length}">${escapeHtml(empty)}</td></tr>`;
  return `<h2>${escapeHtml(heading)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export function buildAccountStatementHtml({ employee, salaries, advances, labels, dir }: AccountStatementInput): string {
  const salaryRows = salaries.map((salary) => `<tr>${cell(salary.month_year)}${cell(formatCurrency(salary.net_salary))}</tr>`);
  const advanceRows = advances.map((advance) => (
    `<tr>${cell(advance.disbursement_date)}${cell(formatCurrency(advance.amount))}${cell(formatCurrency(advanceRemaining(advance)))}</tr>`
  ));
  const phone = employee.phone ? `<p class="meta" dir="ltr">${escapeHtml(employee.phone)}</p>` : '';
  return [
    `<main dir="${dir}">`,
    `<h1>${escapeHtml(labels.title)}</h1>`,
    `<p class="name">${escapeHtml(employee.name)}</p>`,
    phone,
    section(labels.salaries, [labels.month, labels.net], salaryRows, labels.empty),
    section(labels.advances, [labels.date, labels.amount, labels.remaining], advanceRows, labels.empty),
    '</main>',
  ].join('');
}

const STATEMENT_CSS = `
  body { font-family: 'Noto Sans Arabic', sans-serif; color: #121a2b; margin: 24px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 24px 0 8px; }
  .name { font-size: 16px; font-weight: 600; margin: 0; }
  .meta { color: #4c5668; margin: 2px 0 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid #e3e7ee; padding: 6px 8px; text-align: start; }
  th { background: #e6edfb; color: #1e3a8a; }
  td.empty { color: #4c5668; text-align: center; }
`;

export function printAccountStatement(input: AccountStatementInput): void {
  printHtmlDocument({
    title: `${input.labels.title} — ${input.employee.name}`,
    bodyHtml: buildAccountStatementHtml(input),
    css: STATEMENT_CSS,
  });
}
