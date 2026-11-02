import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from './input';

describe('Input component', () => {
  it('renders input with placeholder', () => {
    render(<Input placeholder="أدخل اسم المندوب..." />);
    expect(screen.getByPlaceholderText('أدخل اسم المندوب...')).toBeDefined();
  });

  it('handles value changes', () => {
    const handleChange = vi.fn();
    render(<Input onChange={handleChange} data-testid="test-input" />);
    const input = screen.getByTestId('test-input');
    expect(input).toBeDefined();
  });

  it('is itself the field box: chrome and touch floor live on the input', () => {
    render(<Input aria-label="Search" />);

    const input = screen.getByRole('textbox', { name: 'Search' });

    expect(input.className).toContain('border-[var(--ds-field-border)]');
    expect(input.className).toContain('pointer-coarse:min-h-11');
    expect(input.className).toContain('data-[focused]:ring-2');
    expect(input.className).toContain('focus:ring-2');
  });

  it('lets a caller drop the ring and merge className with inputClassName', () => {
    render(<Input aria-label="Plain" className="data-[focused]:ring-0 focus:ring-0 h-9" inputClassName="font-mono" />);

    const input = screen.getByRole('textbox', { name: 'Plain' });
    expect(input).toHaveClass('data-[focused]:ring-0', 'focus:ring-0', 'h-9', 'font-mono');
    expect(input).not.toHaveClass('data-[focused]:ring-2', 'focus:ring-2');
    expect(input).not.toHaveClass('h-[38px]');
  });

  it('announces a required field', () => {
    render(<Input aria-label="Name" required />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('aria-required', 'true');
  });
});
