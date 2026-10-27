import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { MemoryRouter } from 'react-router-dom';
import { SalarySlipTelegramDeliveryDialog } from './SalarySlipTelegramDeliveryDialog';

const getLogMock = vi.hoisted(() => vi.fn());
vi.mock('@services/telegramService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@services/telegramService')>()),
  getSalarySlipDeliveryLog: getLogMock,
}));

describe('SalarySlipTelegramDeliveryDialog', () => {
  beforeEach(() => { vi.clearAllMocks(); getLogMock.mockResolvedValue([]); });

  it('loads only the selected employee and payroll period', async () => {
    render(<MemoryRouter><LanguageProvider><ReactAriaRootProvider><SalarySlipTelegramDeliveryDialog employeeId="employee-7" employeeName="Rider Seven" monthYear="2026-07" onClose={vi.fn()} /></ReactAriaRootProvider></LanguageProvider></MemoryRouter>);
    await screen.findByText('لا توجد محاولات إرسال لهذه الفترة.');
    await waitFor(() => expect(getLogMock).toHaveBeenCalledWith({ employeeId: 'employee-7', monthYear: '2026-07' }));
  });

  it('clears an old request error when the employee and payroll period change', async () => {
    getLogMock.mockRejectedValueOnce(new Error('old request failed')).mockResolvedValueOnce([]);
    const { rerender } = render(<MemoryRouter><LanguageProvider><ReactAriaRootProvider><SalarySlipTelegramDeliveryDialog employeeId="employee-7" employeeName="Rider Seven" monthYear="2026-07" onClose={vi.fn()} /></ReactAriaRootProvider></LanguageProvider></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('old request failed');

    rerender(<MemoryRouter><LanguageProvider><ReactAriaRootProvider><SalarySlipTelegramDeliveryDialog employeeId="employee-8" employeeName="Rider Eight" monthYear="2026-08" onClose={vi.fn()} /></ReactAriaRootProvider></LanguageProvider></MemoryRouter>);

    await screen.findByText('لا توجد محاولات إرسال لهذه الفترة.');
    expect(screen.queryByText('old request failed')).not.toBeInTheDocument();
  });

  it('shows a localized failure description instead of a raw internal error code', async () => {
    getLogMock.mockResolvedValueOnce([{
      id: 'delivery-1', employee_id: 'employee-7', month_year: '2026-07', status: 'failed',
      telegram_message_id: null, error_code: 'unknown_error', sent_by: null, sent_at: null,
      created_at: '2026-08-21T12:00:00.000Z',
    }]);
    render(<MemoryRouter><LanguageProvider><ReactAriaRootProvider><SalarySlipTelegramDeliveryDialog employeeId="employee-7" employeeName="Rider Seven" monthYear="2026-07" onClose={vi.fn()} /></ReactAriaRootProvider></LanguageProvider></MemoryRouter>);

    expect(await screen.findByText('تعذر إتمام الإرسال. راجع سجل التدقيق للمزيد من التفاصيل.')).toBeInTheDocument();
    expect(screen.queryByText(/unknown_error/u)).not.toBeInTheDocument();
  });
});
