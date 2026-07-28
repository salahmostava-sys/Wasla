import { describe, expect, it } from 'vitest';

import { DEFAULT_RIDER_TEMPLATE } from '@services/telegramService';
import {
  RIDER_TEMPLATE_PLACEHOLDERS,
  TELEGRAM_TEXT_LIMIT,
  describeTemplateIssue,
  findRiderTemplateIssues,
} from './riderTemplateIssues';

describe('findRiderTemplateIssues', () => {
  it('accepts the shipped default template', () => {
    // If this ever fails, the default itself would be rejected on save.
    expect(findRiderTemplateIssues(DEFAULT_RIDER_TEMPLATE)).toEqual([]);
  });

  it('accepts every documented placeholder', () => {
    const template = RIDER_TEMPLATE_PLACEHOLDERS.map((p) => p.tag).join(' ');
    expect(findRiderTemplateIssues(template)).toEqual([]);
  });

  it('reports an unclosed marker with its line number', () => {
    // This is the exact shape that made Telegram answer "can't parse entities".
    const issues = findRiderTemplateIssues('أول سطر\nتم تسجيل *{DAILY_ORDERS} طلب\nآخر سطر');

    expect(issues).toHaveLength(1);
    expect(issues[0].line).toBe(2);
    expect(issues[0].message).toContain('نجمة');
    expect(describeTemplateIssue(issues[0])).toContain('سطر 2');
  });

  it('counts each marker type separately', () => {
    const issues = findRiderTemplateIssues('*bold* _italic');
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('شرطة سفلية');
  });

  it('treats a backslash-escaped marker as literal text', () => {
    // \* is a literal asterisk, so it must not count towards the pairing.
    expect(findRiderTemplateIssues('السعر \\* العدد')).toEqual([]);
    expect(findRiderTemplateIssues('*مضبوط* و \\* حرفية')).toEqual([]);
  });

  it('names a misspelled placeholder instead of just rejecting it', () => {
    const issues = findRiderTemplateIssues('مرحبا {EMPLOYE_NAME}');

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('{EMPLOYE_NAME}');
    expect(issues[0].line).toBe(1);
  });

  it('reports each unknown placeholder once', () => {
    const issues = findRiderTemplateIssues('{FOO} {FOO} {BAR}');
    expect(issues.map((i) => i.message.split(' ')[0])).toEqual(['{FOO}', '{BAR}']);
  });

  it('rejects an empty template', () => {
    expect(findRiderTemplateIssues('   ')).toHaveLength(1);
    expect(findRiderTemplateIssues('   ')[0].message).toContain('فاضي');
  });

  it('rejects a template past the Telegram length limit', () => {
    const issues = findRiderTemplateIssues('ا'.repeat(TELEGRAM_TEXT_LIMIT + 1));
    expect(issues.some((i) => i.message.includes('أطول من الحد'))).toBe(true);
  });
});
