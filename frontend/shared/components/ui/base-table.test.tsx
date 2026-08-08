import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BaseTable } from './base-table';

describe('BaseTable component', () => {
  const columns = [
    { key: 'name', title: 'الاسم' },
    { key: 'role', title: 'الوظيفة' },
  ];

  it('renders a row-shaped skeleton when isLoading is true', () => {
    const { container } = render(<BaseTable ariaLabel="الموظفون" data={[]} columns={columns} isLoading={true} />);
    expect(screen.getByText('الاسم')).toBeDefined();
    expect(screen.getByText('الوظيفة')).toBeDefined();
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: 'الموظفون' })).toHaveAttribute('aria-busy', 'true');
  });

  it('renders empty message when data is empty', () => {
    render(<BaseTable ariaLabel="الموظفون" data={[]} columns={columns} emptyMessage="لا توجد بيانات متاحة" />);
    expect(screen.getByText('لا توجد بيانات متاحة')).toBeDefined();
  });

  it('renders table headers and rows when data is provided', () => {
    const data = [
      { id: '1', name: 'أحمد علي', role: 'مندوب' },
      { id: '2', name: 'سارة خالد', role: 'مشرف' },
    ];

    render(<BaseTable ariaLabel="الموظفون" data={data} columns={columns} />);
    expect(screen.getByText('الاسم')).toBeDefined();
    expect(screen.getByText('الوظيفة')).toBeDefined();
    expect(screen.getByText('أحمد علي')).toBeDefined();
    expect(screen.getByText('سارة خالد')).toBeDefined();
    for (const header of screen.getAllByRole('columnheader')) {
      expect(header).toHaveAttribute('scope', 'col');
    }
    expect(screen.getByRole('region', { name: 'الموظفون' })).toHaveAttribute('tabindex', '0');
  });

  it('marks explicitly numeric columns for aligned monospace rendering', () => {
    render(
      <BaseTable
        ariaLabel="الأرصدة"
        data={[{ id: '1', amount: 1250 }]}
        columns={[{ key: 'amount', title: 'الرصيد', numeric: true }]}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'الرصيد' })).toHaveClass('data-table-numeric');
    expect(screen.getByRole('cell', { name: '1250' })).toHaveClass('data-table-numeric');
  });
});
