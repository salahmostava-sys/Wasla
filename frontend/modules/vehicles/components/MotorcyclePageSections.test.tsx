import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  MotorcycleFileFeedback,
  MotorcycleFiltersToolbar,
  VehicleQueryLimitNotice,
} from './MotorcyclePageSections';

describe('motorcycle page sections', () => {
  it('forwards search changes and exposes the active filter reset', () => {
    const onSearchChange = vi.fn();
    const onReset = vi.fn();
    render(
      <MotorcycleFiltersToolbar
        search="ABC"
        onSearchChange={onSearchChange}
        status="all"
        onStatusChange={vi.fn()}
        type="all"
        onTypeChange={vi.fn()}
        hasActiveFilters
        onReset={onReset}
        visibleCount={3}
        totalCount={12}
      />,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'البحث في المركبات' }), { target: { value: 'XYZ' } });
    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    expect(onSearchChange).toHaveBeenCalledWith('XYZ');
    expect(onReset).toHaveBeenCalledOnce();
    expect(screen.getByText('3')).toHaveClass('font-mono');
  });

  it('announces file errors and only shows the query limit at the boundary', () => {
    const { rerender } = render(<MotorcycleFileFeedback hint={{ kind: 'err', message: 'تعذر الاستيراد' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('تعذر الاستيراد');

    rerender(<VehicleQueryLimitNotice count={999} limit={1000} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    rerender(<VehicleQueryLimitNotice count={1000} limit={1000} />);
    expect(screen.getByRole('status')).toHaveTextContent('1,000');
  });
});
