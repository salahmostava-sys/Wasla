export interface InvoiceItemSnapshot {
  id: string;
  name: string;
  quantity: number;
  unitCost: number;
}

export interface InvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  attachmentUrl: string | null;
  items: InvoiceItemSnapshot[];
}

export interface PriceOffer extends InvoiceItemSnapshot {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  attachmentUrl: string | null;
}

export interface InvoiceComparisonRow {
  normalizedName: string;
  displayName: string;
  offers: PriceOffer[];
  cheapest: PriceOffer;
  savingAgainstHighest: number;
}

export const normalizeInvoiceItemName = (value: string): string => value
  .trim()
  .toLocaleLowerCase('ar')
  .replace(/[أإآ]/gu, 'ا')
  .replace(/ة/gu, 'ه')
  .replace(/ى/gu, 'ي')
  .replace(/[\u064B-\u065F\u0670]/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/\s+/gu, ' ')
  .trim();

const flattenOffers = (invoices: readonly InvoiceSnapshot[]): PriceOffer[] => invoices.flatMap((invoice) =>
  invoice.items.map((invoiceItem) => ({
    ...invoiceItem,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    supplier: invoice.supplier,
    attachmentUrl: invoice.attachmentUrl,
  })),
);

const compareOffers = (left: PriceOffer, right: PriceOffer): number =>
  left.unitCost - right.unitCost
  || right.invoiceDate.localeCompare(left.invoiceDate)
  || left.supplier.localeCompare(right.supplier, 'ar');

export function findCheapestOffers(invoices: readonly InvoiceSnapshot[], query: string): PriceOffer[] {
  const normalizedQuery = normalizeInvoiceItemName(query);
  if (!normalizedQuery) return [];
  return flattenOffers(invoices)
    .filter((offer) => normalizeInvoiceItemName(offer.name).includes(normalizedQuery))
    .sort(compareOffers);
}

export function buildInvoiceComparison(invoices: readonly InvoiceSnapshot[]): InvoiceComparisonRow[] {
  const groups = new Map<string, PriceOffer[]>();
  for (const offer of flattenOffers(invoices)) {
    const key = normalizeInvoiceItemName(offer.name);
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(offer);
    groups.set(key, group);
  }

  return Array.from(groups, ([normalizedName, unsortedOffers]) => {
    const offers = [...unsortedOffers].sort(compareOffers);
    const highest = Math.max(...offers.map((offer) => offer.unitCost));
    return {
      normalizedName,
      displayName: offers[0].name,
      offers,
      cheapest: offers[0],
      savingAgainstHighest: highest - offers[0].unitCost,
    };
  }).sort((left, right) => left.displayName.localeCompare(right.displayName, 'ar'));
}
