import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { EmployeeBasicInfoStep } from './EmployeeBasicInfoStep';
import { employeeFormSchema } from './addEmployee.schema';
import { buildEmployeeDefaultValues } from './addEmployee.utils';
import i18n from '@app/i18n';

function EmployeeForm() {
  const form = useForm({
    defaultValues: buildEmployeeDefaultValues(),
    resolver: zodResolver(employeeFormSchema),
  });
  return <FormProvider {...form}>
    <EmployeeBasicInfoStep />
    <button onClick={() => void form.trigger()}>Validate</button>
    <output aria-label="Stored job title">{form.watch('job_title')}</output>
  </FormProvider>;
}

function renderEmployeeForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><EmployeeForm /></QueryClientProvider>);
}

describe('employee field accessibility', () => {
  it('translates controlled choices without changing their stored values', async () => {
    await i18n.changeLanguage('en');
    try {
      renderEmployeeForm();
      fireEvent.click(screen.getByRole('button', { name: 'Job Title: Choose from list' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Driver' }));
      expect(screen.getByLabelText('Stored job title')).toHaveTextContent('سائق');
      fireEvent.click(screen.getByRole('button', { name: /Nationality/u }));
      expect(await screen.findByRole('option', { name: 'Egyptian' })).toBeInTheDocument();
    } finally {
      await act(async () => { await i18n.changeLanguage('ar'); });
    }
  });

  it('stores a typed translated job title under its canonical value and keeps custom titles', async () => {
    await i18n.changeLanguage('en');
    try {
      renderEmployeeForm();
      const jobTitle = screen.getByRole('textbox', { name: 'Job Title' });
      fireEvent.change(jobTitle, { target: { value: 'driver' } });
      expect(screen.getByLabelText('Stored job title')).toHaveTextContent('سائق');
      expect(jobTitle).toHaveValue('Driver');
      fireEvent.change(jobTitle, { target: { value: 'Driver trainer' } });
      expect(screen.getByLabelText('Stored job title')).toHaveTextContent('Driver trainer');
    } finally {
      await act(async () => { await i18n.changeLanguage('ar'); });
    }
  });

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
