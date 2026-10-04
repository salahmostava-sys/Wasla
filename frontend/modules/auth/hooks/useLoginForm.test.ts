/**
 * Covers the error mapping only — the part that decides what a user sees when a
 * login fails. It was previously buried in the 550-line page component and had no
 * test; extracting it for the redesign made it reachable.
 *
 * The risk it guards: a raw Supabase string reaching the screen. Those are English,
 * name internals ("Invalid login credentials", "over_email_send_rate_limit"), and
 * tell a rider coordinator nothing about what to do next.
 */
import { describe, expect, it } from 'vitest';
import { getFriendlyLoginErrorMessage } from './useLoginForm';
import i18n from '@app/i18n';

/** Echoes the key back, so each assertion names the branch it expects. */
const t = ((key: string) => key) as unknown as Parameters<typeof getFriendlyLoginErrorMessage>[1];

describe('getFriendlyLoginErrorMessage', () => {
  it.each(['ar', 'en'])('keeps unknown backend details out of the %s login alert', (locale) => {
    const raw = 'Error: {"internal":"auth service unavailable"}';
    const message = getFriendlyLoginErrorMessage(raw, i18n.getFixedT(locale));
    expect(message).not.toContain(raw);
    expect(message).not.toContain('internal');
    expect(message).not.toContain('Error:');
    expect(message).not.toBe('loginUnexpectedError');
  });
  it('maps wrong credentials, the most common failure', () => {
    expect(getFriendlyLoginErrorMessage('Invalid login credentials', t)).toBe('loginInvalidCredentials');
    // Supabase casing has changed before; matching must not depend on it.
    expect(getFriendlyLoginErrorMessage('INVALID LOGIN CREDENTIALS', t)).toBe('loginInvalidCredentials');
  });

  it('recognises a disabled account from the Arabic database trigger message', () => {
    // Raised by a trigger, not as an auth code, so it only ever arrives as text.
    expect(getFriendlyLoginErrorMessage('هذا الحساب معطّل. تواصل مع المسؤول.', t)).toBe('loginAccountDisabled');
  });

  it.each([
    ['rate limit exceeded'],
    ['Too Many Requests'],
    ['over_email_send_rate_limit'],
    ['Request failed with status 429'],
  ])('maps %s to the rate-limit message', (raw) => {
    expect(getFriendlyLoginErrorMessage(raw, t)).toBe('loginRateLimited');
  });

  it.each([
    ['TypeError: Failed to fetch'],
    ['fetch failed'],
    ['network error'],
    ['request timed out'],
    ['auth:timeout'],
    ['انتهت مهلة الاتصال'],
  ])('maps %s to the network message', (raw) => {
    expect(getFriendlyLoginErrorMessage(raw, t)).toBe('loginNetworkError');
  });

  it('maps an unconfirmed email in both spellings Supabase uses', () => {
    expect(getFriendlyLoginErrorMessage('Email not confirmed', t)).toBe('loginEmailNotConfirmed');
    expect(getFriendlyLoginErrorMessage('email_not_confirmed', t)).toBe('loginEmailNotConfirmed');
  });

  it('passes an already-translated action failure through unchanged', () => {
    // performLogin substitutes this itself when signIn throws; re-wrapping it would
    // nest the message inside "unexpected error: …".
    expect(getFriendlyLoginErrorMessage('loginActionFailed', t)).toBe('loginActionFailed');
  });

  it('falls back to the unexpected-error key rather than showing raw text bare', () => {
    expect(getFriendlyLoginErrorMessage('some unmapped backend failure', t)).toBe('loginUnexpectedError');
  });
});
