import { z } from 'zod';
import i18n from '@app/i18n';
import type { TFunction } from 'i18next';

const CURRENT_YEAR = new Date().getFullYear();
export const createVehicleFormSchema = (t: TFunction) => {
  const INVALID_YEAR_MESSAGE = t('formUiInvalidYear');
  return z
    .object({
      plate_number: z.string().trim().min(1, t('formUiPlateRequired')),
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
      rental_monthly_amount: z.number().min(0.01, t('formUiRentalAmountRequired')).optional(),
      rental_lessor_name: z.string().trim().optional().or(z.literal('')),
    })
    .superRefine((values, ctx) => {
      if (values.status !== 'rental') return;
      if (!values.rental_start_date) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('formUiRentalStartRequired'),
          path: ['rental_start_date'],
        });
      }
      if (!hasRentalAmount(values.rental_monthly_amount)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('formUiRentalAmountRequired'),
          path: ['rental_monthly_amount'],
        });
      }
      if (!values.rental_lessor_name?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('formUiLessorRequired'),
          path: ['rental_lessor_name'],
        });
      }
    });
};

export const vehicleFormSchema = createVehicleFormSchema(i18n.getFixedT('ar'));

export type VehicleFormValues = z.infer<typeof vehicleFormSchema>;

function hasRentalAmount(value: number | undefined): boolean {
  return Boolean(value && value > 0);
}
