import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { EmployeeOperationsNav } from './EmployeeOperationsNav';

describe('EmployeeOperationsNav', () => {
  it('exposes employee operations as links that can open in a new tab', () => {
    render(
      <MemoryRouter initialEntries={['/employees']}>
        <EmployeeOperationsNav employeeName="أحمد محمد" activeTab="orders" />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: /الرواتب/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /السلف/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /فتح صفحة الطلبات/ })).toHaveAttribute(
      'href',
      `/orders?tab=grid&search=${encodeURIComponent('أحمد محمد')}`,
    );
  });

  it('shows only the independent vehicle assignment action on unrelated tabs', () => {
    render(
      <MemoryRouter>
        <EmployeeOperationsNav employeeName="أحمد محمد" activeTab="overview" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /العهدة/ })).toHaveAttribute(
      'href',
      `/vehicle-assignment?search=${encodeURIComponent('أحمد محمد')}`,
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
