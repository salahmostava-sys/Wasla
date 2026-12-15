import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCompanyHeaderHtml, type CompanyBranding } from './documentBranding';

const branding = (logoUrl: string | null): CompanyBranding => ({
  nameAr: 'شركة',
  nameEn: 'Company',
  unifiedNumber: '700',
  crNumber: '1010',
  taxNumber: '3001',
  address: '',
  logoUrl,
});

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('buildCompanyHeaderHtml logo allow-list', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['a base64 png data URL', PNG],
    ['a base64 jpeg data URL', 'data:image/jpeg;base64,/9j/4AAQ'],
    ['a base64 webp data URL', 'data:image/webp;base64,UklGRg=='],
    ['an app-relative path', '/assets/logo.png'],
  ])('renders %s', (_label, url) => {
    expect(buildCompanyHeaderHtml(branding(url))).toContain('<img src=');
  });

  it.each([
    ['an svg data URL (script vector)', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['a protocol-relative URL', '//evil.test/logo.png'],
    ['a URL with a quote', '/logo".png'],
    ['a URL with whitespace', '/my logo.png'],
    ['an http (non-https) URL', 'http://example.test/logo.png'],
    ['an empty string', '   '],
    ['null', null],
  ])('drops %s', (_label, url) => {
    expect(buildCompanyHeaderHtml(branding(url))).not.toContain('<img');
  });

  it.each(['javascript', 'JaVaScRiPt', 'vbscript'])('rejects the %s scheme as a logo', scheme => {
    const url = `${scheme}:alert(1)`;
    expect(buildCompanyHeaderHtml(branding(url))).not.toContain('<img');
  });

  it('allows an https logo from the configured Supabase origin only', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co');

    expect(buildCompanyHeaderHtml(branding('https://project.supabase.co/storage/logo.png'))).toContain('<img');
    expect(buildCompanyHeaderHtml(branding('https://evil.test/logo.png'))).not.toContain('<img');
  });

  it('allows any https logo when no Supabase origin is configured', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');

    expect(buildCompanyHeaderHtml(branding('https://cdn.example.test/logo.png'))).toContain('<img');
  });

  it('treats an unparseable configured origin like no configured origin (any https logo is allowed)', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'not a url');

    expect(buildCompanyHeaderHtml(branding('https://cdn.example.test/logo.png'))).toContain('<img');
  });

  it('rejects a malformed https URL', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');

    expect(buildCompanyHeaderHtml(branding('https://'))).not.toContain('<img');
  });
});
