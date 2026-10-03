import { describe, expect, it } from 'vitest';
import { getLoginDestination } from './loginDestination';

describe('login destination', () => {
  it('retains the protected page, filters, and fragment after signing in', () => {
    expect(getLoginDestination({ from: { pathname: '/employees', search: '?employee=123', hash: '#documents' } }))
      .toBe('/employees?employee=123#documents');
  });

  it.each([
    undefined,
    { from: null },
    { from: { pathname: 'https://example.com' } },
    { from: { pathname: '//example.com' } },
    { from: { pathname: '/\\example.com' } },
    { from: { pathname: '/login' } },
  ])('falls back to the dashboard for an unusable destination: %j', state => {
    expect(getLoginDestination(state)).toBe('/');
  });
});
