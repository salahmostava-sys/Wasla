import type { AdvanceEditFields, AdvanceEditSnapshot, AdvancePayload } from '@services/advanceService';
import { storageService } from '@services/storageService';
import type { Advance, AdvanceStatus } from '../types/advance.types';

export interface AdvanceFormValues {
  amount: string;
  disbursement_date: string;
  first_deduction_month: string;
  note: string;
}

export interface AdvanceEditFormValues extends AdvanceFormValues {
  status: AdvanceStatus;
}

export function isValidAdvanceAmount(text: string, amount: number): boolean {
  return /^\d+(?:\.\d{1,2})?$/.test(text) && Number.isFinite(amount) && amount > 0 && amount <= 99999999.99;
}

function hasRequiredQuickFields(form: AdvanceFormValues): boolean {
  return Boolean(form.amount && form.disbursement_date && form.first_deduction_month);
}

export function quickAdvanceValidationError(form: AdvanceFormValues): string | null {
  if (!hasRequiredQuickFields(form)) return 'advanceRequiredFields';
  if (!isValidAdvanceAmount(form.amount, Number.parseFloat(form.amount))) return 'advanceInvalidAmount';
  return null;
}

/** Per-field version of quickAdvanceValidationError, so each message can sit under its field. */
export type QuickAdvanceFieldErrors = Partial<Record<'amount' | 'disbursement_date' | 'first_deduction_month', 'required' | 'invalid'>>;

export function quickAdvanceFieldErrors(form: AdvanceFormValues): QuickAdvanceFieldErrors {
  const errors: QuickAdvanceFieldErrors = {};
  if (!form.amount) errors.amount = 'required';
  else if (!isValidAdvanceAmount(form.amount, Number.parseFloat(form.amount))) errors.amount = 'invalid';
  if (!form.disbursement_date) errors.disbursement_date = 'required';
  if (!form.first_deduction_month) errors.first_deduction_month = 'required';
  return errors;
}

export async function uploadAdvanceAttachment(employeeId: string, file: File | null, existing: string | null | undefined): Promise<string | null> {
  if (!file) return existing ?? null;
  const extension = file.name.split('.').pop();
  return await storageService.uploadFile('advance-attachments', `${employeeId}-${Date.now()}.${extension}`, file);
}

export function quickAdvancePayload(employeeId: string, form: AdvanceFormValues, amount: number, attachmentUrl: string | null): AdvancePayload {
  return {
    employee_id: employeeId, amount, monthly_amount: amount, total_installments: 1,
    disbursement_date: form.disbursement_date, first_deduction_month: form.first_deduction_month,
    note: form.note || null, status: 'active', attachment_url: attachmentUrl,
  };
}

export function initialAdvanceEditForm(advance: Advance): AdvanceEditFormValues {
  return {
    amount: advance.amount.toString(), disbursement_date: advance.disbursement_date,
    first_deduction_month: advance.first_deduction_month, status: advance.status, note: advance.note ?? '',
  };
}

export function advanceEditSnapshot(advance: Advance): AdvanceEditSnapshot {
  return {
    amount: advance.amount, monthly_amount: advance.monthly_amount,
    total_installments: advance.total_installments, first_deduction_month: advance.first_deduction_month,
    disbursement_date: advance.disbursement_date, status: advance.status,
    note: advance.note, attachment_url: advance.attachment_url ?? null,
  };
}

export function advanceEditPayload(advance: Advance, form: AdvanceEditFormValues, amount: number, attachmentUrl: string | null): AdvanceEditFields {
  return {
    amount, disbursement_date: form.disbursement_date, monthly_amount: advance.monthly_amount,
    first_deduction_month: form.first_deduction_month, status: form.status,
    note: form.note || null, attachment_url: attachmentUrl,
  };
}
