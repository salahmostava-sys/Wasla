import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SalaryMonthSelector } from './SalaryMonthSelector';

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
