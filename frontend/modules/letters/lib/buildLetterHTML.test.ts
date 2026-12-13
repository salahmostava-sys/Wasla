import { describe, expect, it } from 'vitest';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import { buildLetterHTML, DEFAULT_MANAGER_TITLE, LETTER_CONTAINER_CLASS, SIGNATURE_CAPTION } from './buildLetterHTML';
import { LETTER_NUMBER_PENDING } from './letterNumber';
import type { LetterDocument, LetterheadSnapshot } from '../types/letter.types';

const XSS = '<script>alert(1)</script>';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

const branding: CompanyBranding = {
  nameAr: 'شركة النخبة',
  nameEn: 'Elite',
  unifiedNumber: '',
  crNumber: '1010101010',
  taxNumber: '',
  address: 'الرياض',
  logoUrl: null,
};

const letterhead: LetterheadSnapshot = {
  managerName: 'خالد العتيبي',
  managerTitle: 'المدير العام',
  stampPath: 'stamp-1.png',
  signaturePath: 'signature-1.png',
};

const doc: LetterDocument = {
  number: '2026/0007',
  date: '2026-12-08',
  recipient: 'إدارة المرور',
  salutation: 'السلام عليكم',
  subject: 'تفويض',
  body: 'سطر أول\nسطر ثانٍ',
};

const noImages = { stamp: null, signature: null };

describe('buildLetterHTML', () => {
  it('is an RTL A4 document with the letter container', () => {
    const html = buildLetterHTML(doc, branding, letterhead, noImages);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain(`class="${LETTER_CONTAINER_CLASS}"`);
    expect(html).toContain('size: A4');
  });

  it('prints the number, both dates, subject and manager', () => {
    const html = buildLetterHTML(doc, branding, letterhead, noImages);
    expect(html).toContain('2026/0007');
    expect(html).toContain('2026');
    expect(html).toContain('هـ');
    expect(html).toContain('تفويض');
    expect(html).toContain('خالد العتيبي');
    expect(html).toContain('المدير العام');
  });

  it('turns body newlines into line breaks', () => {
    expect(buildLetterHTML(doc, branding, letterhead, noImages)).toContain('سطر أول<br>سطر ثانٍ');
  });

  it('shows the title as written and omits the heading when the title is cleared', () => {
    const titled = buildLetterHTML({ ...doc, subject: 'سند صرف' }, branding, letterhead, noImages);
    expect(titled).toContain('<h1 class="letter-subject">سند صرف</h1>');
    expect(titled).not.toContain('الموضوع:');
    expect(buildLetterHTML({ ...doc, subject: '' }, branding, letterhead, noImages)).not.toContain('class="letter-subject"');
  });

  it.each([
    ['body', { ...doc, body: XSS }, letterhead, branding],
    ['subject', { ...doc, subject: XSS }, letterhead, branding],
    ['recipient', { ...doc, recipient: XSS }, letterhead, branding],
    ['salutation', { ...doc, salutation: XSS }, letterhead, branding],
    ['manager name', doc, { ...letterhead, managerName: XSS }, branding],
    ['manager title', doc, { ...letterhead, managerTitle: XSS }, branding],
    ['company name', doc, letterhead, { ...branding, nameAr: XSS }],
  ] as const)('escapes markup in the %s', (_label, d, l, b) => {
    const html = buildLetterHTML(d, b, l, noImages);
    expect(html).not.toContain(XSS);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes an attribute-breaking quote in the number', () => {
    const html = buildLetterHTML({ ...doc, number: '"><img src=x onerror=alert(1)>' }, branding, letterhead, noImages);
    expect(html).not.toContain('<img src=x');
  });

  it('renders stamp and signature from data URLs', () => {
    const html = buildLetterHTML(doc, branding, letterhead, { stamp: PNG, signature: PNG });
    expect(html.match(/<img[^>]+data:image\/png;base64/g)).toHaveLength(2);
  });

  it.each(['javascript:alert(1)', 'https://evil.test/stamp.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AA"onerror="x'])(
    'drops an unsafe image source %s',
    (src) => {
      const html = buildLetterHTML(doc, branding, letterhead, { stamp: src, signature: src });
      expect(html).not.toContain(src);
      expect(html).not.toMatch(/class="letter-(stamp|signature)"/);
    },
  );

  it.each(['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'http://insecure.test/logo.png'])(
    'drops an unsafe company logo URL %s',
    (logoUrl) => {
      const html = buildLetterHTML(doc, { ...branding, logoUrl }, letterhead, noImages);
      expect(html).not.toContain(logoUrl);
      expect(html).not.toContain('alt="Logo"');
    },
  );

  it('keeps same-origin https and data:image company logos in the header and blocks external https hosts', () => {
    const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
    const allowedHttpsLogo = supabaseUrl
      ? `${new URL(supabaseUrl).origin}/storage/v1/object/public/company-logos/logo.png`
      : 'https://cdn.example.test/logo.png';
    expect(buildLetterHTML(doc, { ...branding, logoUrl: allowedHttpsLogo }, letterhead, noImages)).toContain('alt="Logo"');
    expect(buildLetterHTML(doc, { ...branding, logoUrl: PNG }, letterhead, noImages)).toContain('alt="Logo"');
    if (supabaseUrl) {
      expect(buildLetterHTML(doc, { ...branding, logoUrl: 'https://untrusted.example.test/pixel.png' }, letterhead, noImages)).not.toContain('alt="Logo"');
    }
  });

  it('ends with a signing line captioned «التوقيع والختم» under the manager', () => {
    const html = buildLetterHTML(doc, branding, letterhead, noImages);
    expect(html).toContain('class="letter-sign-line"');
    expect(html).toContain(`<div class="letter-sign-caption">${SIGNATURE_CAPTION}</div>`);
    expect(html.indexOf('المدير العام')).toBeLessThan(html.indexOf('letter-sign-line"></div>'));
  });

  it('titles the signature block «مدير المؤسسة» when no manager title is set', () => {
    const html = buildLetterHTML(doc, branding, { ...letterhead, managerTitle: ' ' }, noImages);
    expect(html).toContain(`<div class="letter-sign-title">${DEFAULT_MANAGER_TITLE}</div>`);
    expect(buildLetterHTML(doc, branding, null, noImages)).toContain(DEFAULT_MANAGER_TITLE);
  });

  it('renders the recipient and manager in the same signature row on an existing voucher', () => {
    const html = buildLetterHTML({
      ...doc,
      templateKey: 'payment_voucher',
      body: 'سبب الصرف: سلفة\n\nتوقيع المستلم: ........................',
    }, branding, letterhead, noImages);
    const rendered = new DOMParser().parseFromString(html, 'text/html');
    const signers = Array.from(rendered.querySelectorAll('.letter-signatures > .letter-sign'));
    expect(signers.map((signer) => signer.querySelector('.letter-sign-title')?.textContent))
      .toEqual(['توقيع المستلم', 'المدير العام']);
    expect(rendered.querySelector('.letter-body')?.textContent).toBe('سبب الصرف: سلفة');
  });

  it('leaves out the closing and the company signature on an employee-signed document', () => {
    const html = buildLetterHTML({ ...doc, companySigned: false }, branding, letterhead, { stamp: PNG, signature: PNG });
    expect(html).not.toContain('وتقبلوا فائق الاحترام');
    expect(html).not.toContain('class="letter-sign"');
    expect(html).not.toMatch(/<img[^>]+data:image\/png;base64/);
    expect(buildLetterHTML(doc, branding, letterhead, noImages)).toContain('وتقبلوا فائق الاحترام');
  });

  it('shows the pending marker before the first save', () => {
    expect(buildLetterHTML({ ...doc, number: null }, branding, letterhead, noImages)).toContain(LETTER_NUMBER_PENDING);
  });

  it('watermarks a cancelled letter', () => {
    expect(buildLetterHTML({ ...doc, cancelled: true }, branding, letterhead, noImages)).toContain('ملغى');
    expect(buildLetterHTML(doc, branding, letterhead, noImages)).not.toContain('ملغى');
  });

  it('still renders without a letterhead row', () => {
    const html = buildLetterHTML(doc, branding, null, noImages);
    expect(html).toContain('تفويض');
    expect(html).not.toMatch(/undefined|null/);
  });

  it('suppresses browser print headers with zero @page margins and fills a single A4 page with symmetric padding', () => {
    const html = buildLetterHTML(doc, branding, null, noImages);
    expect(html).toContain('@page { size: A4 portrait; margin: 0; }');
    expect(html).toMatch(/@media print \{[\s\S]*?\.letter-page \{[^}]*width: 100%;[^}]*min-height: 296mm;[^}]*padding: 14mm 15mm 12mm;/);
  });

  it('uses compact centered signing lines for both single-signature and dual-signature letters', () => {
    const html = buildLetterHTML(doc, branding, letterhead, noImages);
    expect(html).toContain('.letter-sign-line { width: 150px; max-width: 100%; border-top: 1px solid #555; margin: 4px auto 0; }');
    expect(html).toContain('.letter-signatures .letter-sign { display: flex; flex-direction: column; width: 220px; margin: 0; }');
  });

  it('hides the company stamp until stampApproved is true, and prints preparedByName when provided', () => {
    const unstamped = buildLetterHTML({ ...doc, stampApproved: false }, branding, letterhead, { stamp: PNG, signature: PNG });
    expect(unstamped).not.toContain('class="letter-stamp"');
    expect(unstamped).toContain('class="letter-signature"');

    const stamped = buildLetterHTML({ ...doc, stampApproved: true, preparedByName: 'سارة أحمد' }, branding, letterhead, { stamp: PNG, signature: PNG });
    expect(stamped).toContain('class="letter-stamp"');
    expect(stamped).toContain('أُعدّ بواسطة: سارة أحمد');
  });

  it('keeps the recipient signature on a payment voucher when the manager signature is hidden', () => {
    const html = buildLetterHTML(
      { ...doc, templateKey: 'payment_voucher', companySigned: false, stampApproved: false },
      branding,
      letterhead,
      { stamp: PNG, signature: PNG },
    );
    expect(html).toContain('توقيع المستلم');
    expect(html).not.toContain('المدير العام');
    expect(html).not.toContain('class="letter-signature"');
  });
});
