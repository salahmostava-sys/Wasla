interface InvoiceSourceLog {
  maintenance_parts?: readonly {
    spare_parts?: {
      invoice_number?: string | null;
      invoice_date?: string | null;
    } | null;
  }[] | null;
}

export interface InvoiceReportOption {
  invoiceNumber: string;
  invoiceDate: string | null;
}

export function buildInvoiceReportOptions(logs: readonly InvoiceSourceLog[]): InvoiceReportOption[] {
  const invoices = new Map<string, string | null>();

  for (const log of logs) {
    for (const part of log.maintenance_parts ?? []) {
      const invoiceNumber = part.spare_parts?.invoice_number?.trim();
      if (!invoiceNumber) continue;

      const invoiceDate = part.spare_parts?.invoice_date?.trim() || null;
      const savedDate = invoices.get(invoiceNumber) ?? null;
      if (!invoices.has(invoiceNumber) || (invoiceDate && (!savedDate || invoiceDate > savedDate))) {
        invoices.set(invoiceNumber, invoiceDate);
      }
    }
  }

  return Array.from(invoices, ([invoiceNumber, invoiceDate]) => ({ invoiceNumber, invoiceDate }))
    .sort((left, right) => {
      if (left.invoiceDate !== right.invoiceDate) {
        if (!left.invoiceDate) return 1;
        if (!right.invoiceDate) return -1;
        return right.invoiceDate.localeCompare(left.invoiceDate);
      }
      return right.invoiceNumber.localeCompare(left.invoiceNumber, 'ar', { numeric: true });
    });
}

