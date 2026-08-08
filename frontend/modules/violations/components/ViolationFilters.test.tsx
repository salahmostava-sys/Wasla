import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ViolationFilters from './ViolationFilters';

describe('ViolationFilters', () => {
  it('exposes search, result feedback, and a single reset action when filters are active', () => {
    const setSavedSearch = vi.fn();
    const onReset = vi.fn();

    render(
      <ViolationFilters
        savedSearch="أحمد"
        setSavedSearch={setSavedSearch}
        savedStatusFilter="pending"
        setSavedStatusFilter={vi.fn()}
        resultLabel="2 من 8 سجل"
        onReset={onReset}
      />,
    );

    expect(screen.getByRole('region', { name: 'أدوات جدول المخالفات' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 من 8 سجل');

    fireEvent.change(screen.getByRole('searchbox', { name: 'البحث في المخالفات' }), {
      target: { value: 'سارة' },
    });
    expect(setSavedSearch).toHaveBeenCalledWith('سارة');

    fireEvent.click(screen.getByRole('button', { name: /مسح الفلاتر/ }));
    expect(onReset).toHaveBeenCalledOnce();
  });
});
