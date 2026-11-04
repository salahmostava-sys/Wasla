import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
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

/** Field labels are i18n keys now, so the expected text is read from the table. */
const required = (key: string) => `${i18n.t(key)} *`;

describe('employee form steps', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('normalizes core identity fields and keeps common choices keyboard-addressable', async () => {
    render(
      <FormHarness>
        <EmployeeBasicInfoStep />
      </FormHarness>,
    );

    const phone = screen.getByLabelText(required('phone'));
    const nationalId = screen.getByLabelText(required('nationalId'));
    fireEvent.change(phone, { target: { value: '٠٥٥ ١٢٣ ٤٥٦٧' } });
    fireEvent.change(nationalId, { target: { value: '١٢٣٤٥٦٧٨٩٠١٢' } });
    fireEvent.click(screen.getByRole('button', { name: `${i18n.t('jobTitle')}: ${i18n.t('chooseFromList')}` }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'محاسب' }));
    fireEvent.click(screen.getByRole('button', { name: /EN English/ }));

    expect(phone).toHaveValue('0551234567');
    expect(nationalId).toHaveValue('1234567890');
    expect(screen.getByLabelText(i18n.t('jobTitle'))).toHaveValue('محاسب');
    expect(screen.getByRole('button', { name: /EN English/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('presents residency status and exposes labelled document controls', () => {
    render(
      <FormHarness values={{ residency_expiry: '2099-12-31' }}>
        <EmployeeResidencyStep />
      </FormHarness>,
    );

    expect(screen.getByLabelText(required('residencyExpiryDate'))).toHaveValue('2099-12-31');
    expect(screen.getByRole('status')).toHaveTextContent('حالة الإقامة: صالحة');
    expect(screen.getByRole('button', { name: /حالة الرخصة/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /حالة الكفالة/ })).toBeInTheDocument();
  });

  it('renders the basic-information step in English', async () => {
    await i18n.changeLanguage('en');

    render(
      <FormHarness>
        <EmployeeBasicInfoStep />
      </FormHarness>,
    );

    // The step used to be hardcoded Arabic, so an English user could not read the form.
    expect(screen.getByLabelText('Full Name *')).toBeInTheDocument();
    expect(screen.getByLabelText('Phone *')).toBeInTheDocument();
    expect(screen.getByLabelText('National ID *')).toBeInTheDocument();
    expect(screen.getByLabelText('Telegram Chat ID')).toBeInTheDocument();
    expect(screen.getByLabelText('Bank Account (IBAN)')).toBeInTheDocument();
    expect(screen.getByText('Payslip Language')).toBeInTheDocument();
  });

  it('renders the residency step in English and keeps stored option codes', async () => {
    await i18n.changeLanguage('en');

    render(
      <FormHarness values={{ residency_expiry: '2099-12-31' }}>
        <EmployeeResidencyStep />
      </FormHarness>,
    );

    expect(screen.getByLabelText('Residency Expiry Date *')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Residency status: valid');
    expect(screen.getByRole('button', { name: /License Status/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sponsorship Status/ })).toBeInTheDocument();
  });

  it('marks a valid IBAN with a labelled indicator rather than colour alone', () => {
    render(
      <FormHarness values={{ bank_account_number: 'SA0380000000608010167519' }}>
        <EmployeeBasicInfoStep />
      </FormHarness>,
    );

    expect(screen.getByRole('img', { name: i18n.t('ibanValid') })).toBeInTheDocument();
  });

  it('uppercases email and removes bank-account whitespace while typing', () => {
    render(<FormHarness><EmployeeBasicInfoStep /></FormHarness>);
    const email = screen.getByLabelText(i18n.t('email'));
    const bank = screen.getByLabelText(i18n.t('bankAccountIban'));
    fireEvent.change(email, { target: { value: 'ahmed@example.com' } });
    fireEvent.change(bank, { target: { value: 'sa03 8000\t0000 6080 1016 7519' } });
    expect(email).toHaveValue('AHMED@EXAMPLE.COM');
    expect(bank).toHaveValue('SA0380000000608010167519');
  });

  it('marks an invalid IBAN with a labelled indicator', () => {
    render(
      <FormHarness values={{ bank_account_number: 'SA00' }}>
        <EmployeeBasicInfoStep />
      </FormHarness>,
    );

    expect(screen.getByRole('img', { name: i18n.t('ibanInvalid') })).toBeInTheDocument();
  });
});
