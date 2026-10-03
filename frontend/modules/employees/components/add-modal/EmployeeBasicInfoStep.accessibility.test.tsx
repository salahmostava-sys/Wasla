import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { EmployeeBasicInfoStep } from './EmployeeBasicInfoStep';
import { employeeFormSchema } from './addEmployee.schema';
import { buildEmployeeDefaultValues } from './addEmployee.utils';

function EmployeeForm() {
  const form = useForm({
    defaultValues: buildEmployeeDefaultValues(),
    resolver: zodResolver(employeeFormSchema),
  });
  return <FormProvider {...form}>
    <EmployeeBasicInfoStep />
    <button onClick={() => void form.trigger()}>Validate</button>
  </FormProvider>;
}

function renderEmployeeForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><EmployeeForm /></QueryClientProvider>);
}

describe('employee field accessibility', () => {
  it('names example-bearing fields using their visible labels', () => {
    renderEmployeeForm();
    expect(screen.getByRole('textbox', { name: 'المسمى الوظيفي' })).toHaveAttribute('id', 'employee-job-title');
    expect(screen.getByRole('textbox', { name: /معرّف التليجرام/ })).toHaveAttribute('id', 'employee-telegram-id');
    expect(screen.getByRole('textbox', { name: /رقم الحساب البنكي/ })).toHaveAttribute('id', 'employee-iban');
  });

  it('exposes schema validation errors through the invalid field', async () => {
    renderEmployeeForm();
    fireEvent.click(screen.getByRole('button', { name: 'Validate' }));
    await screen.findByText('الاسم مطلوب');
    const name = screen.getByRole('textbox', { name: /الاسم الكامل/ });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('الاسم مطلوب');
    expect(screen.getByRole('textbox', { name: /رقم الجوال/ })).toHaveAccessibleDescription('رقم الهاتف مطلوب');
    expect(screen.getByRole('textbox', { name: /رقم الهوية/ })).toHaveAccessibleDescription('رقم الهوية مطلوب');
  });
});
