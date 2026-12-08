import type { Advance } from '@modules/employees/components/profile/employeeProfile.types';

/** What is still owed on an advance: its amount less the installments already deducted. */
export function advanceRemaining(advance: Advance): number {
  const paid = (advance.advance_installments ?? [])
    .filter((installment) => installment.status === 'deducted')
    .reduce((sum, installment) => sum + installment.amount, 0);
  return Math.max(advance.amount - paid, 0);
}

/** Total still owed across the active advances. */
export function activeAdvanceRemaining(advances: Advance[]): number {
  return advances
    .filter((advance) => advance.status === 'active')
    .reduce((total, advance) => total + advanceRemaining(advance), 0);
}
