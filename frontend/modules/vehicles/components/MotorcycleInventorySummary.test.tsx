import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MotorcycleInventorySummary } from './MotorcycleInventorySummary';

describe('MotorcycleInventorySummary', () => {
  it('presents the inventory total and every operational status as numeric data', () => {
    render(<MotorcycleInventorySummary summary={{
      total: 21,
      active: 9,
      maintenance: 3,
      breakdown: 2,
      rental: 4,
      ended: 1,
    }} />);

    expect(screen.getByRole('region', { name: 'ملخص مخزون المركبات' })).toBeInTheDocument();
    expect(screen.getByText('إجمالي المركبات').nextElementSibling).toHaveTextContent('21');
    expect(screen.getByText('في الصيانة').nextElementSibling).toHaveTextContent('3');
    expect(screen.getAllByText(/^\d+$/).every((number) => number.classList.contains('font-mono'))).toBe(true);
  });

  it('collapses to a single column on small screens', () => {
    const { container } = render(<MotorcycleInventorySummary summary={{ total: 1, active: 1, maintenance: 0, breakdown: 0, rental: 0, ended: 0 }} />);
    const grid = container.querySelector('.grid') as HTMLElement;
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className.split(' ')).not.toContain('grid-cols-2');
  });
});
