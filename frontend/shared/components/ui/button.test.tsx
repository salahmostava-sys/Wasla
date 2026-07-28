import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button';

describe('Button component', () => {
  it('renders button with children text', () => {
    render(<Button>حفظ التغييرات</Button>);
    expect(screen.getByRole('button', { name: 'حفظ التغييرات' })).toBeDefined();
  });

  it('handles click events', async () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>حفظ</Button>);
    screen.getByRole('button', { name: 'حفظ' }).click();
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('applies variant and size classes correctly', () => {
    render(<Button variant="destructive" size="sm">حذف</Button>);
    const button = screen.getByRole('button', { name: 'حذف' });
    expect(button).toHaveClass('bg-destructive');
    expect(button).toHaveClass('h-8');
  });
});
