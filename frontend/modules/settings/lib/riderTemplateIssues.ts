import { tl } from '@app/i18n/literals';
/**
 * Validation for the rider message template.
 *
 * Two mistakes in this template are invisible until a message is actually sent,
 * and both reach riders:
 *
 *   * An unbalanced *, _ or ` makes Telegram reject the message outright with
 *     "can't parse entities". The server now retries unformatted so delivery
 *     survives, but the rider gets a message full of stray asterisks.
 *   * A misspelled placeholder is not substituted, so the rider is sent the
 *     literal text "{EMPLOYE_NAME}" instead of their name.
 *
 * Catching both while the admin is typing is far cheaper than catching them from
 * a rider's screenshot.
 */

/** The only placeholders the server substitutes — see formatRiderTelegramMessage. */
export const RIDER_TEMPLATE_PLACEHOLDERS = [
  { tag: '{EMPLOYEE_NAME}', get label() { return tl('اسم المندوب'); } },
  { tag: '{DATE}', get label() { return tl('التاريخ'); } },
  { tag: '{DAILY_ORDERS}', get label() { return tl('طلب اليوم'); } },
  { tag: '{MONTH_TOTAL}', get label() { return tl('توتال الشهر'); } },
  { tag: '{TARGET}', get label() { return tl('التارجت'); } },
  { tag: '{REMAINING}', get label() { return tl('المتبقي للتارجت'); } },
] as const;

/** Telegram's hard limit for a single message. */
export const TELEGRAM_TEXT_LIMIT = 4096;

const MARKERS = [
  { char: '*', get label() { return tl('نجمة *'); } },
  { char: '_', get label() { return tl('شرطة سفلية _'); } },
  { char: '`', get label() { return tl('علامة كود `'); } },
] as const;

export type TemplateIssue = {
  message: string;
  /** 1-based line the problem sits on, when it can be pinned down. */
  line?: number;
};

const KNOWN_TAGS = new Set<string>(RIDER_TEMPLATE_PLACEHOLDERS.map((p) => p.tag));

const lineOfIndex = (template: string, index: number) =>
  template.slice(0, index + 1).split('\n').length;

/**
 * Blanks out everything Telegram will never see as markup, keeping the string the
 * same length so reported line numbers still match what the admin is looking at.
 *
 * Placeholders must be blanked: {DAILY_ORDERS} and {MONTH_TOTAL} each contain an
 * underscore, but they are replaced by digits before the message is sent. Counting
 * those underscores flagged the default template's own placeholders as broken
 * markup — and only stayed hidden because the default happens to contain two.
 */
const maskNonMarkup = (template: string) =>
  template
    .replace(/\{[^{}\n]*\}/gu, (match) => ' '.repeat(match.length))
    .replace(/\\[^\n]/gu, '  ');

function findUnbalancedMarkers(template: string): TemplateIssue[] {
  const masked = maskNonMarkup(template);
  const issues: TemplateIssue[] = [];

  for (const { char, label } of MARKERS) {
    const count = masked.split(char).length - 1;
    if (count % 2 === 0) continue;

    const index = masked.lastIndexOf(char);
    issues.push({
      message: tl('{{label}} غير متوازنة: عددها {{count}} — لازم يكون زوجي (كل علامة تفتح لازم تتقفل).', { label, count }),
      line: index >= 0 ? lineOfIndex(template, index) : undefined,
    });
  }

  return issues;
}

function findUnknownPlaceholders(template: string): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const seen = new Set<string>();

  for (const match of template.matchAll(/\{[^{}\n]*\}/gu)) {
    const tag = match[0];
    if (KNOWN_TAGS.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    issues.push({
      message: tl('{{tag}} ليس متغيراً معروفاً — سيصل إلى المندوب كنص حرفي. استخدم الأزرار أدناه لإدخال المتغيرات.', { tag }),
      line: lineOfIndex(template, match.index ?? 0),
    });
  }

  return issues;
}

/**
 * Everything wrong with the template, most consequential first. An empty array
 * means it is safe to save.
 */
export function findRiderTemplateIssues(template: string): TemplateIssue[] {
  if (template.trim() === '') {
    return [{ message: tl('القالب فارغ — يجب أن يحتوي على نص الرسالة.') }];
  }

  const issues = [...findUnknownPlaceholders(template), ...findUnbalancedMarkers(template)];

  if (template.length > TELEGRAM_TEXT_LIMIT) {
    issues.push({
      message: tl('القالب أطول من الحد المسموح: {{templateCount}} حرف من {{TELEGRAM_TEXT_LIMIT}}.', { templateCount: template.length, TELEGRAM_TEXT_LIMIT }),
    });
  }

  return issues;
}

/** Human-readable one-liner, with the line number when known. */
export const describeTemplateIssue = (issue: TemplateIssue) =>
  issue.line ? tl('سطر {{line}}: {{message}}', { line: issue.line, message: issue.message }) : issue.message;
