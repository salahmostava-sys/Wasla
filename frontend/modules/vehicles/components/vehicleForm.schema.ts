import { z } from 'zod';

const CURRENT_YEAR = new Date().getFullYear();
const INVALID_YEAR_MESSAGE = 'سنة غير صحيحة';

export const vehicleFormSchema = z
  .object({
    plate_number: z.string().trim().min(1, 'رقم اللوحة مطلوب'),
    plate_number_en: z.string().trim().optional().or(z.literal('')),
    type: z.enum(['motorcycle', 'car']),
    brand: z.string().trim().optional().or(z.literal('')),
    model: z.string().trim().optional().or(z.literal('')),
    year: z
      .number({ invalid_type_error: INVALID_YEAR_MESSAGE })
      .int(INVALID_YEAR_MESSAGE)
      .min(1980, INVALID_YEAR_MESSAGE)
      .max(CURRENT_YEAR + 1, INVALID_YEAR_MESSAGE)
      .optional(),
    status: z.enum(['active', 'maintenance', 'breakdown', 'rental', 'ended', 'inactive']),
    has_fuel_chip: z.boolean(),
    insurance_expiry: z.string().optional().or(z.literal('')),
    registration_expiry: z.string().optional().or(z.literal('')),
    authorization_expiry: z.string().optional().or(z.literal('')),
    chassis_number: z.string().trim().optional().or(z.literal('')),
    serial_number: z.string().trim().optional().or(z.literal('')),
    notes: z.string().optional().or(z.literal('')),
    rental_start_date: z.string().optional().or(z.literal('')),
    rental_monthly_amount: z.number().min(0.01, 'يرجى إدخال مبلغ إيجار شهري صحيح').optional(),
    rental_lessor_name: z.string().trim().optional().or(z.literal('')),
  })
  .superRefine((values, ctx) => {
    if (values.status !== 'rental') return;
    if (!values.rental_start_date) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'يرجى إدخال تاريخ بدء الإيجار', path: ['rental_start_date'] });
    }
    if (!(values.rental_monthly_amount && values.rental_monthly_amount > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'يرجى إدخال مبلغ إيجار شهري صحيح', path: ['rental_monthly_amount'] });
    }
    if (!values.rental_lessor_name?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'يرجى إدخال اسم الشخص أو الشركة المؤجّرة', path: ['rental_lessor_name'] });
    }
  });

export type VehicleFormValues = z.infer<typeof vehicleFormSchema>;
