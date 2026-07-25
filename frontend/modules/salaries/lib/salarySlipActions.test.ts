import { describe, expect, it } from 'vitest';
import { previewSlipInIframe } from './salarySlipActions';

describe('previewSlipInIframe — sandbox effectiveness', () => {
  it('never grants allow-scripts together with allow-same-origin', () => {
    // These two tokens together VOID the sandbox: a srcdoc frame inherits the
    // parent origin, so scripted content can reach parent.document and remove
    // the sandbox attribute from its own frame. A payslip is pure HTML/CSS, so
    // allow-scripts is not needed and must never be reintroduced.
    const container = document.createElement('div');
    previewSlipInIframe(container, '<p>payslip</p>');

    const iframe = container.querySelector('iframe');
    expect(iframe).not.toBeNull();

    const tokens = (iframe!.getAttribute('sandbox') ?? '').split(/\s+/).filter(Boolean);
    expect(tokens).not.toEqual(expect.arrayContaining(['allow-scripts', 'allow-same-origin']));
    expect(tokens).not.toContain('allow-scripts');
  });

  it('still renders the slip through srcdoc with a sandbox applied', () => {
    const container = document.createElement('div');
    previewSlipInIframe(container, '<p>payslip</p>');

    const iframe = container.querySelector('iframe');
    expect(iframe!.srcdoc).toBe('<p>payslip</p>');
    expect(iframe!.getAttribute('sandbox')).toBe('allow-same-origin');
  });

  it('replaces previous content instead of stacking iframes', () => {
    const container = document.createElement('div');
    previewSlipInIframe(container, '<p>first</p>');
    previewSlipInIframe(container, '<p>second</p>');

    expect(container.querySelectorAll('iframe')).toHaveLength(1);
    expect(container.querySelector('iframe')!.srcdoc).toBe('<p>second</p>');
  });
});
