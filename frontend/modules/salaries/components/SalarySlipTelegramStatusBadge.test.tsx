import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';

import { SalarySlipTelegramStatusBadge } from './SalarySlipTelegramStatusBadge';

describe('SalarySlipTelegramStatusBadge', () => {
  it.each([
    ['not_linked', 'غير مرتبط'],
    ['not_sent', 'لم يُرسل'],
    ['sending', 'جارٍ الإرسال'],
    ['sent', 'تم الإرسال'],
    ['failed', 'فشل'],
  ] as const)('renders the required Payroll row state %s', (status, label) => {
    render(<LanguageProvider><SalarySlipTelegramStatusBadge status={status} /></LanguageProvider>);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
