import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FilterChips } from './filter-chips';

const items = [
  { value: 'all', label: 'الكل', count: 42 },
  { value: 'active', label: 'نشط', count: 30 },
  { value: 'inactive', label: 'غير نشط', count: 12 },
];

describe('FilterChips', () => {
  it('renders each chip as its label and count inside a labelled group', () => {
    render(<FilterChips items={items} value="all" onChange={() => {}} label="حالة المندوب" />);
    expect(screen.getByRole('group', { name: 'حالة المندوب' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /نشط\s*30/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('marks only the selected chip as pressed, in pale primary', () => {
    render(<FilterChips items={items} value="active" onChange={() => {}} label="حالة" />);
    const active = screen.getByRole('button', { name: /^نشط/ });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(active).toHaveClass('bg-accent', 'text-accent-foreground');
    expect(screen.getByRole('button', { name: /الكل/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports the chosen value', () => {
    const onChange = vi.fn();
    render(<FilterChips items={items} value="all" onChange={onChange} label="حالة" />);
    fireEvent.click(screen.getByRole('button', { name: /غير نشط/ }));
    expect(onChange).toHaveBeenCalledWith('inactive');
  });
});
