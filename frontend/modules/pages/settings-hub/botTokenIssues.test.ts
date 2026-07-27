import { describe, expect, it } from 'vitest';

import { findBotTokenIssue } from './botTokenIssues';

describe('findBotTokenIssue', () => {
  it('treats a blank field as "keep the stored token"', () => {
    expect(findBotTokenIssue('')).toBeNull();
    expect(findBotTokenIssue('   ')).toBeNull();
  });

  it('accepts a real BotFather token', () => {
    expect(findBotTokenIssue('123456789:AAHlqXcvbnMASDFghjklZXCVbnm1234567890')).toBeNull();
  });

  it('rejects an autofilled password, naming the actual problem', () => {
    // Chrome autofilled the admin's own credential into this field. Length alone
    // would have let a long password through to the database.
    const issue = findBotTokenIssue('MyR3allyLongPassword!!2026');
    expect(issue).toContain('مش شكل توكن بوت');
  });

  it('rejects a token missing the secret half', () => {
    expect(findBotTokenIssue('123456789:short')).toContain('صيغة التوكن');
  });

  it('rejects a token missing the numeric bot id', () => {
    expect(findBotTokenIssue(':AAHlqXcvbnMASDFghjklZXCVbnm1234567890')).toContain('صيغة التوكن');
  });

  it('ignores surrounding whitespace from a paste', () => {
    expect(findBotTokenIssue('  123456789:AAHlqXcvbnMASDFghjklZXCVbnm1234567890  ')).toBeNull();
  });
});
