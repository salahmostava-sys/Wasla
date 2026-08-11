import { describe, expect, it } from 'vitest';

import { buildInvoiceComparison, findCheapestOffers, type InvoiceSnapshot } from './invoiceComparison';

const invoices: InvoiceSnapshot[] = [
  {
    id: 'invoice-1', invoiceNumber: 'A-10', invoiceDate: '2026-08-01', supplier: 'مؤسسة النور', attachmentUrl: null,
    items: [
      { id: 'item-1', name: 'بطارية 70 أمبير', quantity: 2, unitCost: 180 },
      { id: 'item-2', name: 'زيت هيدروليك', quantity: 4, unitCost: 25 },
    ],
  },
  {
    id: 'invoice-2', invoiceNumber: 'B-20', invoiceDate: '2026-08-10', supplier: 'مؤسسة الوفاء', attachmentUrl: null,
    items: [
      { id: 'item-3', name: 'بطارية 70 امبير', quantity: 1, unitCost: 165 },
      { id: 'item-4', name: 'زيت هيدروليك', quantity: 6, unitCost: 27 },
    ],
  },
];

describe('invoice comparison', () => {
  it('groups equivalent item names and marks the cheapest supplier', () => {
    const comparison = buildInvoiceComparison(invoices);
    const battery = comparison.find((row) => row.normalizedName === 'بطاريه 70 امبير');

    expect(battery?.offers).toHaveLength(2);
    expect(battery?.cheapest.supplier).toBe('مؤسسة الوفاء');
    expect(battery?.cheapest.unitCost).toBe(165);
    expect(battery?.savingAgainstHighest).toBe(15);
  });

  it('returns matching offers ordered by lowest unit price then newest invoice', () => {
    const offers = findCheapestOffers(invoices, 'بطارية');

    expect(offers.map((offer) => [offer.supplier, offer.unitCost])).toEqual([
      ['مؤسسة الوفاء', 165],
      ['مؤسسة النور', 180],
    ]);
  });

  it('returns no offers until a useful item name is entered', () => {
    expect(findCheapestOffers(invoices, '  ')).toEqual([]);
  });
});
