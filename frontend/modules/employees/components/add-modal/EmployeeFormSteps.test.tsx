import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { buildEmployeeDefaultValues } from './addEmployee.utils';
import type { EmployeeFormValues } from './addEmployee.schema';
import { EmployeeBasicInfoStep } from './EmployeeBasicInfoStep';
import { EmployeeResidencyStep } from './EmployeeResidencyStep';

vi.mock('@shared/hooks/useCommercialRecords', () => ({
  useCommercialRecords: () => ({ recordNames: ['سجل الرياض'] }),
}));

function FormHarness({ children, values }: Readonly<{ children: ReactNode; values?: Partial<EmployeeFormValues> }>) {
  const form = useForm<EmployeeFormValues>({
    defaultValues: { ...buildEmployeeDefaultValues(), ...values },
  });
  return <FormProvider {...form}>{children}</FormProvider>;
}

describe('employee form steps', () => {
  it('normalizes core identity fields and keeps common choices keyboard-addressable', () => {
    render(
      <FormHarness>
        <EmployeeBasicInfoStep />
      </FormHarness>,
    );

    const phone = screen.getByLabelText('رقم الهاتف *');
    const nationalId = screen.getByLabelText('رقم الهوية الوطنية *');
    fireEvent.change(phone, { target: { value: '٠٥٥ ١٢٣ ٤٥٦٧' } });
    fireEvent.change(nationalId, { target: { value: '١٢٣٤٥٦٧٨٩٠١٢' } });
    fireEvent.click(screen.getByRole('button', { name: 'محاسب' }));
    fireEvent.click(screen.getByRole('button', { name: /EN English/ }));

    expect(phone).toHaveValue('0551234567');
    expect(nationalId).toHaveValue('1234567890');
    expect(screen.getByLabelText('المسمى الوظيفي')).toHaveValue('محاسب');
    expect(screen.getByRole('button', { name: /EN English/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('presents residency status and exposes labelled document controls', () => {
    render(
      <FormHarness values={{ residency_expiry: '2099-12-31' }}>
        <EmployeeResidencyStep />
      </FormHarness>,
    );

    expect(screen.getByLabelText('تاريخ انتهاء الإقامة *')).toHaveValue('2099-12-31');
    expect(screen.getByRole('status')).toHaveTextContent('حالة الإقامة: صالحة');
    expect(screen.getByRole('button', { name: /حالة الرخصة/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /حالة الكفالة/ })).toBeInTheDocument();
  });
});
