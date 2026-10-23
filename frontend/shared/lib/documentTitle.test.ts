import { afterEach, describe, expect, it } from 'vitest';
import { resetDocumentTitleState, setDocumentBaseTitle, setDocumentTitleBadge } from './documentTitle';

describe('documentTitle', () => {
  afterEach(() => resetDocumentTitleState());

  it('keeps the badge when the page title changes, and the page title when the badge changes', () => {
    setDocumentBaseTitle('شركة مهمة التوصيل | لوحة التحكم');
    setDocumentTitleBadge(74);
    expect(document.title).toBe('(74) شركة مهمة التوصيل | لوحة التحكم');
    setDocumentBaseTitle('شركة مهمة التوصيل | الطلبات');
    expect(document.title).toBe('(74) شركة مهمة التوصيل | الطلبات');
    setDocumentTitleBadge(0);
    expect(document.title).toBe('شركة مهمة التوصيل | الطلبات');
  });

  it('caps the badge at 99+', () => {
    setDocumentBaseTitle('وصلة');
    setDocumentTitleBadge(250);
    expect(document.title).toBe('(99+) وصلة');
  });
});
