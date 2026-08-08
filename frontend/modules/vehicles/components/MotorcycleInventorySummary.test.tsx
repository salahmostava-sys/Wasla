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
      inactive: 2,
      ended: 1,
    }} />);

    expect(screen.getByRole('region', { name: 'ملخص مخزون المركبات' })).toBeInTheDocument();
    expect(screen.getByText('إجمالي المركبات').nextElementSibling).toHaveTextContent('21');
    expect(screen.getByText('في الصيانة').nextElementSibling).toHaveTextContent('3');
    expect(screen.getAllByText(/^\d+$/).every((number) => number.classList.contains('font-mono'))).toBe(true);
  });
});
