import { describe, expect, it } from 'vitest';

import { buildInvoiceReportOptions } from './invoiceReportOptions';

describe('buildInvoiceReportOptions', () => {
  it('returns unique invoice numbers with their dates ordered newest first', () => {
    const logs = [
      {
        maintenance_parts: [
          { spare_parts: { invoice_number: 'INV-001', invoice_date: '2026-07-01' } },
          { spare_parts: { invoice_number: 'INV-003', invoice_date: '2026-08-10' } },
        ],
      },
      {
        maintenance_parts: [
          { spare_parts: { invoice_number: 'INV-002', invoice_date: '2026-08-01' } },
          { spare_parts: { invoice_number: 'INV-003', invoice_date: '2026-08-10' } },
        ],
      },
    ];

    expect(buildInvoiceReportOptions(logs)).toEqual([
      { invoiceNumber: 'INV-003', invoiceDate: '2026-08-10' },
      { invoiceNumber: 'INV-002', invoiceDate: '2026-08-01' },
      { invoiceNumber: 'INV-001', invoiceDate: '2026-07-01' },
    ]);
  });

  it('places invoices without a date after dated invoices', () => {
    const logs = [
      { maintenance_parts: [{ spare_parts: { invoice_number: 'OLD', invoice_date: null } }] },
      { maintenance_parts: [{ spare_parts: { invoice_number: 'NEW', invoice_date: '2026-08-11' } }] },
    ];

    expect(buildInvoiceReportOptions(logs)).toEqual([
      { invoiceNumber: 'NEW', invoiceDate: '2026-08-11' },
      { invoiceNumber: 'OLD', invoiceDate: null },
    ]);
  });
});
