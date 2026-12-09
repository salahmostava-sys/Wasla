import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SalaryMonthSelector, SalarySummaryCards } from './SalaryMonthSelector';
import type { SalaryRow } from '@modules/salaries/types/salary.types';

describe('SalaryMonthSelector', () => {
  it('renders page title and navigation links', () => {
    render(
      <MemoryRouter>
        <SalaryMonthSelector
          loadingData={false}
          previewBackendError={null}
        />
      </MemoryRouter>
    );

    const ordersLink = screen.getByRole('link', { name: /الطلبات|orders/i });
    expect(ordersLink).toBeInTheDocument();
    expect(ordersLink).toHaveAttribute('href', '/orders');
  });

  it('renders status badge when backend error occurs', () => {
    render(
      <MemoryRouter>
        <SalaryMonthSelector
          loadingData={false}
          previewBackendError="خطأ في محرك الرواتب"
        />
      </MemoryRouter>
    );

    expect(screen.getByText('المحرك غير متاح')).toBeInTheDocument();
  });
});

describe('SalarySummaryCards', () => {
  const row = (platformSalaries: Record<string, number>, jobTitle = 'مندوب') =>
    ({ platformSalaries, jobTitle }) as unknown as SalaryRow;
  const computeRow = () => ({ totalPlatformSalary: 0, totalAdditions: 0, totalWithSalary: 0, totalDeductions: 0, netSalary: 500, remaining: 0 });

  it('draws the totals as summary tiles and each platform as a white card with its colour dot, all without icons', () => {
    const { container } = render(
      <SalarySummaryCards
        totalNet={12000}
        platforms={['جاهز']}
        platformColors={{ جاهز: { header: '#ff0000', headerText: '#fff', cellBg: '', valueColor: '', focusBorder: '' } }}
        filtered={[row({ جاهز: 3000 }), row({}, 'محاسب')]}
        computeRow={computeRow}
      />,
    );
    const tones = [...container.querySelectorAll('[data-summary-tone]')].map((card) => card.getAttribute('data-summary-tone'));
    expect(tones).toEqual(['primary', 'brand', 'info']);
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('12,000')).toHaveClass('kpi-value');
    expect(screen.getByText('3,000')).toHaveClass('kpi-value');
    expect(container.querySelector('[data-summary-tone="brand"] [aria-hidden="true"]')).toHaveStyle({ backgroundColor: '#ff0000' });
  });

  it('shows placeholders instead of zero totals while the month loads', () => {
    render(
      <SalarySummaryCards
        totalNet={0}
        platforms={['جاهز']}
        platformColors={{}}
        filtered={[]}
        computeRow={computeRow}
        loading
      />,
    );
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getAllByLabelText('…')).toHaveLength(3);
  });
});
