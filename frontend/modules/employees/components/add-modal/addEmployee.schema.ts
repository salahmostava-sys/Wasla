import { EMPLOYEE_STATUSES } from '@shared/constants/employeeStatus';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import {
  isValidEmployeeNationalId,
  isValidEmployeePhone,
} from '@modules/employees/lib/employeeFieldValidation';
import { isValidIBAN } from '@shared/lib/banks';
import { tl, tlKey } from '@app/i18n/literals';

const phoneSchema = z
  .string()
  .trim()
  .min(1, tlKey('رقم الهاتف مطلوب'))
  .refine(isValidEmployeePhone, tlKey('رقم هاتف غير صحيح'));

const nationalIdSchema = z
  .string()
  .trim()
  .min(1, tlKey('رقم الهوية مطلوب'))
  .refine(isValidEmployeeNationalId, tlKey('رقم هوية غير صحيح (10 أرقام)'));

const MAX_QIWA_CONTRACT_VALUE = 9_999_999_999.99;

const optionalQiwaContractValue = z
  .string()
  .trim()
  .optional()
  .or(z.literal(''))
  .refine(
    (value) => value === undefined
      || value === ''
      || (/^\d+(?:\.\d{1,2})?$/.test(value)
        && Number.isFinite(Number(value))
        && Number(value) <= MAX_QIWA_CONTRACT_VALUE),
    tlKey('قيمة عقد قوى يجب أن تكون رقماً غير سالب بمنزلتين عشريتين كحد أقصى'),
  );

const optionalQiwaMoney = optionalQiwaContractValue;

/** Parse a form money string to a number, or null when blank/undefined. */
const parseQiwaMoney = (v: string | undefined): number | null =>
  v === undefined || v === '' ? null : Number(v);


export const employeeFormSchema = z
  .object({
    name: z.string().trim().min(2, tlKey('الاسم مطلوب')),
    name_en: z.string().trim().optional().or(z.literal('')),
    job_title: z.string().trim().optional().or(z.literal('')),
    phone: phoneSchema,
    email: z.string().trim().email(tlKey('بريد غير صحيح')).optional().or(z.literal('')),
    national_id: nationalIdSchema,
    nationality: z.string().trim().optional().or(z.literal('')),
    commercial_record: z.string().trim().optional().or(z.literal('')),
    qiwa_contract_value: optionalQiwaContractValue,
    qiwa_basic_salary: optionalQiwaMoney,
    qiwa_housing_allowance: optionalQiwaMoney,
    qiwa_transport_allowance: optionalQiwaMoney,
    qiwa_other_cash_allowances: optionalQiwaMoney,
    bank_account_number: z
      .string()
      .trim()
      .optional()
      .or(z.literal(''))
      .refine((value) => !value || isValidIBAN(value), tlKey('رقم آيبان غير صحيح')),
    cities: z.array(z.string().trim().min(1)).default([]),
    join_date: z.string().optional().or(z.literal('')),
    birth_date: z.string().optional().or(z.literal('')),
    residency_expiry: z.string().trim().min(1, tlKey('تاريخ انتهاء الإقامة مطلوب')),
    health_insurance_expiry: z.string().optional().or(z.literal('')),
    license_expiry: z.string().optional().or(z.literal('')),
    probation_end_date: z.string().optional().or(z.literal('')),
    probation_days: z.string().optional().or(z.literal('')),
    license_status: z.enum(['has_license', 'no_license', 'applied']),
    sponsorship_status: z.enum(['sponsored', 'not_sponsored', 'absconded', 'terminated']),
    status: z.enum(EMPLOYEE_STATUSES).default('active'),
    preferred_language: z.enum(['ar', 'en']).default('ar'),
    telegram_chat_id: z.string().trim().optional().or(z.literal('')),
    telegram_username: z.string().trim().optional().or(z.literal('')),
  })
  .superRefine((v, ctx) => {
    // When all four Qiwa components are present, the stored contract total must
    // agree with their sum (decimal-safe, 2dp). Do not export inconsistent data.
    const components = [
      parseQiwaMoney(v.qiwa_basic_salary),
      parseQiwaMoney(v.qiwa_housing_allowance),
      parseQiwaMoney(v.qiwa_transport_allowance),
      parseQiwaMoney(v.qiwa_other_cash_allowances),
    ];
    const present = components.filter((part): part is number => part !== null);
    const total = parseQiwaMoney(v.qiwa_contract_value);
    if (total === null || present.length !== components.length) return;
    const sum = Math.round(present.reduce((acc, part) => acc + part, 0) * 100) / 100;
    const storedTotal = Math.round(total * 100) / 100;
    if (Math.abs(sum - storedTotal) > 0.005) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['qiwa_contract_value'],
        message: tl('إجمالي قيمة العقد في قوى ({{value}}) لا يساوي مجموع مكوّناته ({{value2}})', { value: storedTotal.toFixed(2), value2: sum.toFixed(2) }),
      });
    }
  });

export type EmployeeFormValues = z.infer<typeof employeeFormSchema>;
/** What the form holds before zod applies defaults and transforms. */
export type EmployeeFormInput = z.input<typeof employeeFormSchema>;

export async function validateEmployeeStep(
  step: number,
  trigger: ReturnType<typeof useForm<EmployeeFormInput, unknown, EmployeeFormValues>>['trigger']
) {
  if (step === 0) return await trigger(['name', 'phone', 'national_id', 'bank_account_number']);
  if (step === 1) return await trigger(['residency_expiry']);
  return true;
}
