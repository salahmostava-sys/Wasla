import type { Advance, Installment } from '../types/advance.types';

export type AdvanceTransactionRow = Installment & {
  advanceDate: string;
  advanceTotal: number;
  attachmentUrl: string | null | undefined;
};

export const advanceTransactionRows = (advances: Advance[]): AdvanceTransactionRow[] =>
  advances.flatMap((advance) =>
    (advance.advance_installments ?? []).map((installment) => ({
      ...installment,
      advanceDate: advance.disbursement_date,
      advanceTotal: advance.amount,
      attachmentUrl: advance.attachment_url,
    })),
  ).sort((first, second) => first.month_year.localeCompare(second.month_year));
