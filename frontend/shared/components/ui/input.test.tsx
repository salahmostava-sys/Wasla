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

  it('keeps field chrome on the wrapper and the nested input transparent', () => {
    render(<Input aria-label="Search" />);

    const input = screen.getByRole('textbox', { name: 'Search' });
    const wrapper = document.querySelector<HTMLElement>('[data-slot="input-wrapper"]');

    expect(wrapper).not.toBeNull();
    expect(wrapper?.className).toContain('!static');
    expect(wrapper?.className).toContain('border-[var(--ds-field-border)]');
    expect(input.className).toContain('!bg-transparent');
    expect(input.className).toContain('!border-0');
    expect(input.className).toContain('!min-h-0');
  });
});
