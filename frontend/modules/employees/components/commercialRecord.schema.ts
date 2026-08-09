import { z } from 'zod';

const optionalMoneyStringSchema = z
  .string()
  .trim()
  .optional()
  .or(z.literal(''))
  .refine((value) => {
    if (!value) return true;
    const normalized = value.replaceAll(',', '');
    return Number.isFinite(Number(normalized)) && Number(normalized) >= 0;
  }, 'تكلفة التجديد يجب أن تكون رقماً موجباً أو صفراً');

export const commercialRecordFormSchema = z.object({
  name: z.string().trim().min(1, 'اسم السجل التجاري مطلوب'),
  registrationNumber: z.string().trim().optional().or(z.literal('')),
  residencyRenewalMonthlyCost: optionalMoneyStringSchema,
  residencyRenewalCostPeriod: z.enum(['monthly', 'yearly']),
});

export type CommercialRecordFormValues = z.infer<typeof commercialRecordFormSchema>;

export const emptyCommercialRecordFormValues: CommercialRecordFormValues = {
  name: '',
  registrationNumber: '',
  residencyRenewalMonthlyCost: '',
  residencyRenewalCostPeriod: 'monthly',
};
